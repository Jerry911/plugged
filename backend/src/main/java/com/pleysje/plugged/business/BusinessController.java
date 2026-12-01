// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
package com.pleysje.plugged.business;

import com.pleysje.plugged.logging.ApiLog;
import com.pleysje.plugged.security.Authentications;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The professional features (BusinessService), for the signed-in user:
 * <ul>
 *   <li>GET /api/customers, POST /api/customers {document}, PUT /api/customers/{id} {document}, DELETE /api/customers/{id}: his clients</li>
 *   <li>GET /api/invoices[?project=id] (without documents), GET /api/invoices/{id}, POST /api/invoices {kind, date, total, clientName,
 *       projectId, creditFor, document}: issues it with the next number (409 when dated before the last one of its series),
 *       PUT /api/invoices/{id}/paid {paid}</li>
 *   <li>GET /api/sign-requests?project=id, POST /api/sign-requests {projectId, document}, DELETE /api/sign-requests/{id}: offertes sent to
 *       the client to sign (the link is /?sign=token)</li>
 * </ul>
 * Making or changing needs the professional features on (403). The client signs without an account: PublicSignController.
 */
@RestController
public class BusinessController {
    private static final Logger log = LoggerFactory.getLogger(BusinessController.class);
    private final BusinessService service;

    public BusinessController(BusinessService service) {
        this.service = service;
    }

    @GetMapping("/api/customers")
    public List<BusinessService.Customer> customers(Authentication authentication) {
        return service.customers(Authentications.userId(authentication));
    }

    @PostMapping("/api/customers")
    public ResponseEntity<BusinessService.Customer> createCustomer(@RequestBody BusinessService.CustomerSave save, Authentication authentication) {
        return ApiLog.run(log, "POST /api/customers", "", () -> ResponseEntity.status(HttpStatus.CREATED).body(service.createCustomer(Authentications.userId(authentication), save)));
    }

    @PutMapping("/api/customers/{id}")
    public BusinessService.Customer saveCustomer(@PathVariable long id, @RequestBody BusinessService.CustomerSave save, Authentication authentication) {
        return ApiLog.run(log, "PUT /api/customers/{id}", "id=" + id, () -> service.saveCustomer(Authentications.userId(authentication), id, save));
    }

    @DeleteMapping("/api/customers/{id}")
    public ResponseEntity<Void> deleteCustomer(@PathVariable long id, Authentication authentication) {
        return ApiLog.run(log, "DELETE /api/customers/{id}", "id=" + id, () -> {
            service.deleteCustomer(Authentications.userId(authentication), id);
            return ResponseEntity.noContent().<Void>build();
        });
    }

    @GetMapping("/api/invoices")
    public List<BusinessService.InvoiceSummary> invoices(@RequestParam(value = "project", required = false) Long projectId, Authentication authentication) {
        return service.invoices(Authentications.userId(authentication), projectId);
    }

    @GetMapping("/api/invoices/{id}")
    public BusinessService.Invoice invoice(@PathVariable long id, Authentication authentication) {
        return service.invoice(Authentications.userId(authentication), id);
    }

    @PostMapping("/api/invoices")
    public ResponseEntity<BusinessService.Invoice> issue(@RequestBody BusinessService.InvoiceIssue issue, Authentication authentication) {
        return ApiLog.run(log, "POST /api/invoices", "", () -> ResponseEntity.status(HttpStatus.CREATED).body(service.issue(Authentications.userId(authentication), issue)));
    }

    @PutMapping("/api/invoices/{id}/paid")
    public BusinessService.InvoiceSummary paid(@PathVariable long id, @RequestBody Map<String, String> body, Authentication authentication) {
        return ApiLog.run(log, "PUT /api/invoices/{id}/paid", "id=" + id, () -> service.setPaid(Authentications.userId(authentication), id, body == null ? null : body.get("paid")));
    }

    @GetMapping("/api/sign-requests")
    public List<BusinessService.SignRequest> signRequests(@RequestParam("project") long projectId, Authentication authentication) {
        return service.signRequests(Authentications.userId(authentication), projectId);
    }

    @PostMapping("/api/sign-requests")
    public ResponseEntity<BusinessService.SignRequest> createSignRequest(@RequestBody BusinessService.SignRequestCreate create, Authentication authentication) {
        return ApiLog.run(log, "POST /api/sign-requests", "", () -> ResponseEntity.status(HttpStatus.CREATED).body(service.createSignRequest(Authentications.userId(authentication), create)));
    }

    @DeleteMapping("/api/sign-requests/{id}")
    public ResponseEntity<Void> deleteSignRequest(@PathVariable long id, Authentication authentication) {
        return ApiLog.run(log, "DELETE /api/sign-requests/{id}", "id=" + id, () -> {
            service.deleteSignRequest(Authentications.userId(authentication), id);
            return ResponseEntity.noContent().<Void>build();
        });
    }
}
