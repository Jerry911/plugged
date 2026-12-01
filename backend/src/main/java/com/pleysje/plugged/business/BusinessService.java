// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
package com.pleysje.plugged.business;

import com.pleysje.plugged.entity.AppUser;
import com.pleysje.plugged.i18n.LocalizedStatusException;
import com.pleysje.plugged.repository.UserRepository;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * The professional features of a user (Mijn account › Professioneel): his clients, his invoices and creditnota's, and the offertes he sends
 * to sign. Making or changing them needs the professional features on (403 otherwise); what was made stays readable when he switches them
 * off, and an issued invoice never changes.
 */
@Service
public class BusinessService {
    private static final Logger log = LoggerFactory.getLogger(BusinessService.class);
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final SecureRandom RANDOM = new SecureRandom();
    static final int MAX_CUSTOMERS = 5_000, MAX_CUSTOMER_BYTES = 20_000, MAX_DOCUMENT_BYTES = 2_000_000, MAX_SIGNATURE_LENGTH = 300_000,
            MAX_OPEN_SIGN_REQUESTS = 200, SIGN_DAYS = 30, MAX_NAME = 100;

    /** A client: {id, name, updated, document}. */
    public record Customer(long id, String name, String updated, JsonNode document) {
    }

    /** What the editor sends for a client. */
    public record CustomerSave(JsonNode document) {
    }

    /** An invoice in the list: without its document. */
    public record InvoiceSummary(long id, String kind, String number, String date, String total, String clientName, Long projectId, Long creditFor,
                                 String paid, String created) {
    }

    /** A whole invoice. */
    public record Invoice(long id, String kind, String number, String date, String total, String clientName, Long projectId, Long creditFor,
                          String paid, String created, JsonNode document) {
    }

    /** POST /api/invoices: {kind, date, total, clientName, projectId, creditFor, document}. */
    public record InvoiceIssue(String kind, String date, String total, String clientName, Long projectId, Long creditFor, JsonNode document) {
    }

    /** An offerte sent to sign, as its owner sees it. */
    public record SignRequest(long id, String token, long projectId, String created, String expires, String signedAt, String signerName, String signature) {
    }

    /** POST /api/sign-requests: {projectId, document}. */
    public record SignRequestCreate(Long projectId, JsonNode document) {
    }

    /** The offerte as the client sees it at the link. */
    public record PublicSignRequest(JsonNode document, String created, String expires, String signedAt, String signerName, String signature) {
    }

    /** POST /api/public/sign/{token}: {name, signature}. */
    public record Signing(String name, String signature) {
    }

    private final UserRepository users;
    private final CustomerRepository customers;
    private final InvoiceRepository invoices;
    private final SignRequestRepository signRequests;

    private final TransactionTemplate transactions;

    public BusinessService(UserRepository users, CustomerRepository customers, InvoiceRepository invoices, SignRequestRepository signRequests,
                           PlatformTransactionManager transactionManager) {
        this.transactions = new TransactionTemplate(transactionManager);
        this.users = users;
        this.customers = customers;
        this.invoices = invoices;
        this.signRequests = signRequests;
    }

    private void requireProfessional(long userId) {
        AppUser user = users.findById(userId).orElseThrow(() -> new LocalizedStatusException(HttpStatus.UNAUTHORIZED, "auth.signInRequired"));
        if (!user.isProfessional()) throw new LocalizedStatusException(HttpStatus.FORBIDDEN, "business.notProfessional");
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node == null ? null : node.get(field);
        return value == null || value.isNull() ? "" : value.asString().trim();
    }

    // --- clients ---

    @Transactional(readOnly = true)
    public List<Customer> customers(long userId) {
        return customers.findByOwnerUserIdOrderByNameAsc(userId).stream().map(BusinessService::customerOf).toList();
    }

    private static Customer customerOf(CustomerEntity entity) {
        return new Customer(entity.getId(), entity.getName(), entity.getUpdated(), JSON.readTree(entity.getJson()));
    }

    private static String customerJson(CustomerSave save) {
        if (save == null || save.document() == null || !save.document().isObject()) throw new LocalizedStatusException(HttpStatus.BAD_REQUEST, "customer.invalid");
        String name = text(save.document(), "name");
        if (name.isEmpty() || name.length() > 200) throw new LocalizedStatusException(HttpStatus.BAD_REQUEST, "customer.nameRequired");
        String json = JSON.writeValueAsString(save.document());
        if (json.length() > MAX_CUSTOMER_BYTES) throw new LocalizedStatusException(HttpStatus.BAD_REQUEST, "customer.invalid");
        return json;
    }

    @Transactional
    public Customer createCustomer(long userId, CustomerSave save) {
        requireProfessional(userId);
        String json = customerJson(save);
        if (customers.countByOwnerUserId(userId) >= MAX_CUSTOMERS) throw new LocalizedStatusException(HttpStatus.CONFLICT, "customer.tooMany", MAX_CUSTOMERS);
        CustomerEntity entity = customers.save(new CustomerEntity(userId, text(save.document(), "name"), json, Instant.now().toString()));
        log.info("User {} added client {}", userId, entity.getId());
        return customerOf(entity);
    }

    private CustomerEntity ownCustomer(long userId, long id) {
        return customers.findById(id).filter(entity -> entity.getOwnerUserId() == userId)
                .orElseThrow(() -> new LocalizedStatusException(HttpStatus.NOT_FOUND, "customer.notFound"));
    }

    @Transactional
    public Customer saveCustomer(long userId, long id, CustomerSave save) {
        requireProfessional(userId);
        CustomerEntity entity = ownCustomer(userId, id);
        entity.setJson(customerJson(save));
        entity.setName(text(save.document(), "name"));
        entity.setUpdated(Instant.now().toString());
        log.info("User {} changed client {}", userId, id);
        return customerOf(entity);
    }

    @Transactional
    public void deleteCustomer(long userId, long id) {
        customers.delete(ownCustomer(userId, id));
        log.info("User {} removed client {}", userId, id);
    }

    // --- invoices ---

    private static InvoiceSummary summaryOf(InvoiceEntity entity) {
        return new InvoiceSummary(entity.getId(), entity.getKind(), entity.getNumber(), entity.getDate(), entity.getTotal(), entity.getClientName(),
                entity.getProjectId(), entity.getCreditFor(), entity.getPaid(), entity.getCreated());
    }

    private static Invoice invoiceOf(InvoiceEntity entity) {
        return new Invoice(entity.getId(), entity.getKind(), entity.getNumber(), entity.getDate(), entity.getTotal(), entity.getClientName(),
                entity.getProjectId(), entity.getCreditFor(), entity.getPaid(), entity.getCreated(), JSON.readTree(entity.getJson()));
    }

    /** His invoices, the newest first; only those of one project when {@code projectId} is given. */
    @Transactional(readOnly = true)
    public List<InvoiceSummary> invoices(long userId, Long projectId) {
        return (projectId == null ? invoices.findByOwnerUserIdOrderByYearDescKindAscSeqDesc(userId) : invoices.findByOwnerUserIdAndProjectIdOrderByIdAsc(userId, projectId))
                .stream().map(BusinessService::summaryOf).toList();
    }

    private InvoiceEntity ownInvoice(long userId, long id) {
        return invoices.findById(id).filter(entity -> entity.getOwnerUserId() == userId)
                .orElseThrow(() -> new LocalizedStatusException(HttpStatus.NOT_FOUND, "invoice.notFound"));
    }

    @Transactional(readOnly = true)
    public Invoice invoice(long userId, long id) {
        return invoiceOf(ownInvoice(userId, id));
    }

    private static LocalDate date(String text, String key) {
        try {
            return LocalDate.parse(text == null ? "" : text.trim());
        } catch (DateTimeParseException invalid) {
            throw new LocalizedStatusException(HttpStatus.BAD_REQUEST, key);
        }
    }

    /**
     * Issues an invoice or creditnota: the next number of its series (kind and year of its date). Its date may not be before that of the
     * last one of the series (the numbers follow the dates). A creditnota names the invoice it corrects.
     */
    public Invoice issue(long userId, InvoiceIssue issue) {
        // two at the same moment can take the same number: the unique constraint refuses one, which tries again
        for (int attempt = 0; ; attempt++) {
            try {
                return transactions.execute(status -> issueOnce(userId, issue));
            } catch (DataIntegrityViolationException taken) {
                if (attempt >= 4) throw taken;
            }
        }
    }

    private Invoice issueOnce(long userId, InvoiceIssue issue) {
        requireProfessional(userId);
        if (issue == null || issue.document() == null || !issue.document().isObject()) throw new LocalizedStatusException(HttpStatus.BAD_REQUEST, "invoice.invalid");
        String kind = "credit".equals(issue.kind()) ? "credit" : "invoice".equals(issue.kind()) ? "invoice" : null;
        if (kind == null) throw new LocalizedStatusException(HttpStatus.BAD_REQUEST, "invoice.invalid");
        LocalDate date = date(issue.date(), "invoice.invalidDate");
        String total = issue.total() == null ? "" : issue.total().trim();
        if (!total.matches("-?\\d{1,12}(\\.\\d{1,2})?")) throw new LocalizedStatusException(HttpStatus.BAD_REQUEST, "invoice.invalid");
        Long creditFor = null;
        if ("credit".equals(kind)) {
            if (issue.creditFor() == null) throw new LocalizedStatusException(HttpStatus.BAD_REQUEST, "invoice.creditWithoutInvoice");
            InvoiceEntity original = ownInvoice(userId, issue.creditFor());
            if (!"invoice".equals(original.getKind())) throw new LocalizedStatusException(HttpStatus.BAD_REQUEST, "invoice.creditWithoutInvoice");
            creditFor = original.getId();
        }
        String json = JSON.writeValueAsString(issue.document());
        if (json.length() > MAX_DOCUMENT_BYTES) throw new LocalizedStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "invoice.tooLarge");
        String clientName = issue.clientName() == null ? null : issue.clientName().trim();
        if (clientName != null && clientName.length() > 200) clientName = clientName.substring(0, 200);
        int year = date.getYear();
        InvoiceEntity last = invoices.findFirstByOwnerUserIdAndKindAndYearOrderBySeqDesc(userId, kind, year).orElse(null);
        if (last != null && date.isBefore(LocalDate.parse(last.getDate())))
            throw new LocalizedStatusException(HttpStatus.CONFLICT, "invoice.dateBeforeLast", last.getNumber(), last.getDate());
        InvoiceEntity entity = invoices.saveAndFlush(new InvoiceEntity(userId, kind, year, last == null ? 1 : last.getSeq() + 1, date.toString(), total, clientName,
                issue.projectId(), creditFor, Instant.now().toString(), json));
        log.info("User {} issued {} {}", userId, kind, entity.getNumber());
        return invoiceOf(entity);
    }

    /** Marks an invoice paid on that date (yyyy-MM-dd), or not paid (null). */
    @Transactional
    public InvoiceSummary setPaid(long userId, long id, String paid) {
        InvoiceEntity entity = ownInvoice(userId, id);
        entity.setPaid(paid == null || paid.isBlank() ? null : date(paid, "invoice.invalidDate").toString());
        return summaryOf(entity);
    }

    // --- signing ---

    private static SignRequest requestOf(SignRequestEntity entity) {
        return new SignRequest(entity.getId(), entity.getToken(), entity.getProjectId(), entity.getCreated(), entity.getExpires(), entity.getSignedAt(),
                entity.getSignerName(), entity.getSignature());
    }

    @Transactional(readOnly = true)
    public List<SignRequest> signRequests(long userId, long projectId) {
        return signRequests.findByOwnerUserIdAndProjectIdOrderByIdDesc(userId, projectId).stream().map(BusinessService::requestOf).toList();
    }

    @Transactional
    public SignRequest createSignRequest(long userId, SignRequestCreate create) {
        requireProfessional(userId);
        if (create == null || create.projectId() == null || create.document() == null || !create.document().isObject())
            throw new LocalizedStatusException(HttpStatus.BAD_REQUEST, "signing.invalid");
        String json = JSON.writeValueAsString(create.document());
        if (json.length() > MAX_DOCUMENT_BYTES) throw new LocalizedStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "signing.tooLarge");
        if (signRequests.countByOwnerUserIdAndSignedAtIsNull(userId) >= MAX_OPEN_SIGN_REQUESTS)
            throw new LocalizedStatusException(HttpStatus.CONFLICT, "signing.tooMany", MAX_OPEN_SIGN_REQUESTS);
        byte[] secret = new byte[24];
        RANDOM.nextBytes(secret);
        Instant now = Instant.now();
        SignRequestEntity entity = signRequests.save(new SignRequestEntity(Base64.getUrlEncoder().withoutPadding().encodeToString(secret), userId, create.projectId(), json,
                now.toString(), now.plus(SIGN_DAYS, ChronoUnit.DAYS).toString()));
        log.info("User {} sent the offerte of project {} to sign ({})", userId, create.projectId(), entity.getId());
        return requestOf(entity);
    }

    @Transactional
    public void deleteSignRequest(long userId, long id) {
        SignRequestEntity entity = signRequests.findById(id).filter(request -> request.getOwnerUserId() == userId)
                .orElseThrow(() -> new LocalizedStatusException(HttpStatus.NOT_FOUND, "signing.notFound"));
        signRequests.delete(entity);
        log.info("User {} withdrew sign request {}", userId, id);
    }

    /** The request of the link: 404 for a token nobody made (or withdrew), 410 when it expired and was not signed. */
    private SignRequestEntity byToken(String token) {
        SignRequestEntity entity = token == null || token.length() > 64 ? null : signRequests.findByToken(token).orElse(null);
        if (entity == null) throw new LocalizedStatusException(HttpStatus.NOT_FOUND, "signing.notFound");
        if (entity.getSignedAt() == null && Instant.parse(entity.getExpires()).isBefore(Instant.now()))
            throw new LocalizedStatusException(HttpStatus.GONE, "signing.expired");
        return entity;
    }

    @Transactional(readOnly = true)
    public PublicSignRequest publicSignRequest(String token) {
        SignRequestEntity entity = byToken(token);
        return new PublicSignRequest(JSON.readTree(entity.getJson()), entity.getCreated(), entity.getExpires(), entity.getSignedAt(), entity.getSignerName(), entity.getSignature());
    }

    /** The client signs: once (409 when it is signed already), with his name and a drawn signature (a PNG). */
    @Transactional
    public PublicSignRequest sign(String token, Signing signing) {
        SignRequestEntity entity = byToken(token);
        if (entity.getSignedAt() != null) throw new LocalizedStatusException(HttpStatus.CONFLICT, "signing.alreadySigned");
        String name = signing == null || signing.name() == null ? "" : signing.name().trim();
        if (name.isEmpty() || name.length() > MAX_NAME) throw new LocalizedStatusException(HttpStatus.BAD_REQUEST, "signing.nameRequired");
        String signature = signing.signature() == null ? "" : signing.signature();
        if (!signature.matches("data:image/png;base64,[A-Za-z0-9+/=]+") || signature.length() > MAX_SIGNATURE_LENGTH)
            throw new LocalizedStatusException(HttpStatus.BAD_REQUEST, "signing.invalidSignature");
        entity.sign(name, signature, Instant.now().toString());
        log.info("Sign request {} was signed", entity.getId());
        return publicSignRequest(token);
    }

    // --- the account ---

    /** His clients, invoices and sign requests, for the copy of his data. */
    @Transactional(readOnly = true)
    public void export(long userId, ObjectNode out) {
        ArrayNode clientList = out.putArray("customers");
        customers.findByOwnerUserIdOrderByNameAsc(userId).forEach(entity -> clientList.add(JSON.readTree(entity.getJson())));
        ArrayNode invoiceList = out.putArray("invoices");
        for (InvoiceEntity entity : invoices.findByOwnerUserIdOrderByYearDescKindAscSeqDesc(userId)) {
            ObjectNode node = (ObjectNode) JSON.valueToTree(summaryOf(entity));
            node.set("document", JSON.readTree(entity.getJson()));
            invoiceList.add(node);
        }
        ArrayNode requestList = out.putArray("signRequests");
        for (SignRequestEntity entity : signRequests.findByOwnerUserId(userId)) {
            ObjectNode node = requestList.addObject();
            node.put("project", entity.getProjectId());
            node.put("created", entity.getCreated());
            node.put("signedAt", entity.getSignedAt());
            node.put("signerName", entity.getSignerName());
        }
    }

    /** Removes his clients, invoices and sign requests (with his account). */
    @Transactional
    public void removeAll(long userId) {
        customers.deleteAll(customers.findByOwnerUserIdOrderByNameAsc(userId));
        invoices.deleteAll(invoices.findByOwnerUserId(userId));
        signRequests.deleteAll(signRequests.findByOwnerUserId(userId));
    }
}
