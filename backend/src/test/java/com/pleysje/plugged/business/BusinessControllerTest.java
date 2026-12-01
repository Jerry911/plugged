// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
package com.pleysje.plugged.business;

import com.pleysje.plugged.entity.AppUser;
import com.pleysje.plugged.repository.ProjectRepository;
import com.pleysje.plugged.repository.SymbolRepository;
import com.pleysje.plugged.repository.UserGroupRepository;
import com.pleysje.plugged.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.json.JsonMapper;

import static com.pleysje.plugged.TestAccounts.account;
import static com.pleysje.plugged.TestAccounts.as;
import static org.hamcrest.Matchers.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** The professional features: the switch on the account, clients, invoices with their numbers, and signing an offerte by link. */
@SpringBootTest(properties = "plugged.admin.email=admin@example.be")
@AutoConfigureMockMvc
class BusinessControllerTest {
    static final JsonMapper JSON = JsonMapper.builder().build();
    static final String PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    @Autowired
    MockMvc mvc;
    @Autowired
    UserRepository users;
    @Autowired
    ProjectRepository projects;
    @Autowired
    UserGroupRepository groups;
    @Autowired
    SymbolRepository symbols;
    @Autowired
    CustomerRepository customers;
    @Autowired
    InvoiceRepository invoices;
    @Autowired
    SignRequestRepository signRequests;

    AppUser alice, bob;

    @BeforeEach
    void clean() {
        removeAll();
        com.pleysje.plugged.TestAccounts.clean(groups, projects, users, symbols);
        alice = account(users, "Alice", false);
        bob = account(users, "Bob", false);
    }

    @AfterEach
    void removeAll() {
        customers.deleteAll();
        invoices.deleteAll();
        signRequests.deleteAll();
    }

    private void professional(AppUser user, boolean on) throws Exception {
        mvc.perform(put("/api/account/professional").with(as(user)).contentType(MediaType.APPLICATION_JSON).content("{\"professional\":" + on + "}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.professional").value(on));
    }

    private String issue(AppUser user, String kind, String date, Long creditFor, int expected) throws Exception {
        String body = "{\"kind\":\"" + kind + "\",\"date\":\"" + date + "\",\"total\":\"121.00\",\"clientName\":\"Klant BV\",\"projectId\":7"
                + (creditFor == null ? "" : ",\"creditFor\":" + creditFor) + ",\"document\":{\"lines\":[]}}";
        return mvc.perform(post("/api/invoices").with(as(user)).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().is(expected)).andReturn().getResponse().getContentAsString();
    }

    @Test
    void theProfessionalFeaturesAreOffForANewAccountAndNeededToMakeSomething() throws Exception {
        mvc.perform(get("/api/account/professional").with(as(alice))).andExpect(jsonPath("$.professional").value(false));
        mvc.perform(get("/api/auth/status").with(as(alice))).andExpect(jsonPath("$.user.professional").value(false));
        mvc.perform(post("/api/customers").with(as(alice)).contentType(MediaType.APPLICATION_JSON).content("{\"document\":{\"name\":\"Klant BV\"}}"))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.messageKey").value("business.notProfessional"));
        issue(alice, "invoice", "2026-12-01", null, 403);
        professional(alice, true);
        mvc.perform(get("/api/auth/status").with(as(alice))).andExpect(jsonPath("$.user.professional").value(true));
        mvc.perform(get("/api/account/export").with(as(alice))).andExpect(jsonPath("$.account.professional").value(true))
                .andExpect(jsonPath("$.customers").isArray()).andExpect(jsonPath("$.invoices").isArray());
    }

    @Test
    void clientsAreOwnAndNeedAName() throws Exception {
        professional(alice, true);
        mvc.perform(post("/api/customers").with(as(alice)).contentType(MediaType.APPLICATION_JSON).content("{\"document\":{\"name\":\" \"}}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.messageKey").value("customer.nameRequired"));
        long id = JSON.readTree(mvc.perform(post("/api/customers").with(as(alice)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"document\":{\"name\":\"Voorbeeld BV\",\"vat\":\"BE0123456749\"}}")).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).path("id").asLong();
        mvc.perform(put("/api/customers/" + id).with(as(alice)).contentType(MediaType.APPLICATION_JSON).content("{\"document\":{\"name\":\"Andere BV\"}}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Andere BV"));
        mvc.perform(get("/api/customers").with(as(alice))).andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].document.name").value("Andere BV"));
        mvc.perform(get("/api/customers").with(as(bob))).andExpect(jsonPath("$", hasSize(0)));
        professional(bob, true);
        mvc.perform(put("/api/customers/" + id).with(as(bob)).contentType(MediaType.APPLICATION_JSON).content("{\"document\":{\"name\":\"x\"}}"))
                .andExpect(status().isNotFound());
        mvc.perform(delete("/api/customers/" + id).with(as(alice))).andExpect(status().isNoContent());
        mvc.perform(get("/api/customers").with(as(alice))).andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void invoicesAreNumberedPerSeriesInOrderOfDateAndNeverChange() throws Exception {
        professional(alice, true);
        professional(bob, true);
        long first = JSON.readTree(issue(alice, "invoice", "2026-12-01", null, 201)).path("id").asLong();
        assertNumber(issue(alice, "invoice", "2026-12-03", null, 201), "F2026-0002");
        // not dated before the last one of the series
        mvc.perform(post("/api/invoices").with(as(alice)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"kind\":\"invoice\",\"date\":\"2026-12-02\",\"total\":\"10\",\"document\":{}}"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.messageKey").value("invoice.dateBeforeLast"));
        // a new year, another user: a series of their own
        assertNumber(issue(alice, "invoice", "2027-01-02", null, 201), "F2027-0001");
        assertNumber(issue(bob, "invoice", "2026-12-01", null, 201), "F2026-0001");
        // a creditnota: for an own invoice
        issue(alice, "credit", "2026-12-05", null, 400);
        issue(bob, "credit", "2026-12-05", first, 404);
        String credit = issue(alice, "credit", "2026-12-05", first, 201);
        assertNumber(credit, "C2026-0001");
        mvc.perform(get("/api/invoices?project=7").with(as(alice))).andExpect(jsonPath("$", hasSize(4)));
        mvc.perform(get("/api/invoices").with(as(alice))).andExpect(jsonPath("$[0].number").value("F2027-0001"));
        mvc.perform(get("/api/invoices/" + first).with(as(bob))).andExpect(status().isNotFound());
        mvc.perform(put("/api/invoices/" + first + "/paid").with(as(alice)).contentType(MediaType.APPLICATION_JSON).content("{\"paid\":\"2026-12-20\"}"))
                .andExpect(jsonPath("$.paid").value("2026-12-20"));
        mvc.perform(get("/api/invoices/" + first).with(as(alice))).andExpect(jsonPath("$.paid").value("2026-12-20"))
                .andExpect(jsonPath("$.document.lines").isArray());
        // switched off: what was issued stays readable
        professional(alice, false);
        mvc.perform(get("/api/invoices").with(as(alice))).andExpect(jsonPath("$", hasSize(4)));
    }

    private static void assertNumber(String body, String number) {
        org.junit.jupiter.api.Assertions.assertEquals(number, JSON.readTree(body).path("number").asString());
    }

    @Test
    void theClientSignsTheOfferteOnceByLinkWithoutAnAccount() throws Exception {
        professional(alice, true);
        String token = JSON.readTree(mvc.perform(post("/api/sign-requests").with(as(alice)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"projectId\":7,\"document\":{\"details\":{\"number\":\"OFF-1\"}}}")).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).path("token").asString();
        mvc.perform(get("/api/public/sign/" + token)).andExpect(status().isOk()).andExpect(jsonPath("$.document.details.number").value("OFF-1"))
                .andExpect(jsonPath("$.signedAt").doesNotExist());
        mvc.perform(get("/api/public/sign/nothing")).andExpect(status().isNotFound());
        mvc.perform(post("/api/public/sign/" + token).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"A. Klant\",\"signature\":\"data:text/html,x\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.messageKey").value("signing.invalidSignature"));
        mvc.perform(post("/api/public/sign/" + token).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"A. Klant\",\"signature\":\"" + PNG + "\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.signerName").value("A. Klant"));
        mvc.perform(post("/api/public/sign/" + token).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"B\",\"signature\":\"" + PNG + "\"}"))
                .andExpect(status().isConflict());
        mvc.perform(get("/api/sign-requests?project=7").with(as(alice))).andExpect(jsonPath("$[0].signerName").value("A. Klant"))
                .andExpect(jsonPath("$[0].signature").value(startsWith("data:image/png")));
        mvc.perform(get("/api/sign-requests?project=7").with(as(bob))).andExpect(jsonPath("$", hasSize(0)));
        long id = signRequests.findByToken(token).orElseThrow().getId();
        mvc.perform(delete("/api/sign-requests/" + id).with(as(bob))).andExpect(status().isNotFound());
        mvc.perform(delete("/api/sign-requests/" + id).with(as(alice))).andExpect(status().isNoContent());
        mvc.perform(get("/api/public/sign/" + token)).andExpect(status().isNotFound());
    }
}
