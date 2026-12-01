// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
package com.pleysje.plugged.business;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/**
 * An issued factuur or creditnota of a professional user (table {@code invoices}). Once issued it never changes (the law wants the
 * invoice as it was sent): only whether and when it was paid. The number is given here, without gaps and in order of date, one series per
 * kind and year per user: F2026-0001, F2026-0002, ... and C2026-0001 for the creditnota's. The document is the invoice as the editor made
 * it (frontend model/invoice.js): its lines, totals, client and company.
 */
@Entity
@Table(name = "invoices", uniqueConstraints = @UniqueConstraint(columnNames = {"owner_user_id", "kind", "invoice_year", "seq"}))
public class InvoiceEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "owner_user_id", nullable = false)
    private long ownerUserId;
    /** invoice or credit. */
    @Column(nullable = false, length = 10)
    private String kind;
    @Column(name = "invoice_year", nullable = false)
    private int year;
    @Column(nullable = false)
    private int seq;
    @Column(name = "invoice_number", nullable = false, length = 20)
    private String number;
    /** The date of the invoice, yyyy-MM-dd. */
    @Column(name = "invoice_date", nullable = false, length = 10)
    private String date;
    /** The total including VAT, as text (the editor computed it). */
    @Column(nullable = false, length = 20)
    private String total;
    @Column(name = "client_name", length = 200)
    private String clientName;
    @Column(name = "project_id")
    private Long projectId;
    /** The invoice a creditnota corrects. */
    @Column(name = "credit_for")
    private Long creditFor;
    /** When it was paid, yyyy-MM-dd; null = not (yet). */
    @Column(length = 10)
    private String paid;
    @Column(nullable = false, length = 40)
    private String created;
    @Lob
    @Column(nullable = false, length = 2_000_000)
    private String json;

    protected InvoiceEntity() {
    }

    public InvoiceEntity(long ownerUserId, String kind, int year, int seq, String date, String total, String clientName, Long projectId,
                         Long creditFor, String created, String json) {
        this.ownerUserId = ownerUserId;
        this.kind = kind;
        this.year = year;
        this.seq = seq;
        this.number = numberOf(kind, year, seq);
        this.date = date;
        this.total = total;
        this.clientName = clientName;
        this.projectId = projectId;
        this.creditFor = creditFor;
        this.created = created;
        this.json = json;
    }

    /** F2026-0001 for an invoice, C2026-0001 for a creditnota. */
    static String numberOf(String kind, int year, int seq) {
        return ("credit".equals(kind) ? "C" : "F") + year + "-" + String.format("%04d", seq);
    }

    public Long getId() { return id; }
    public long getOwnerUserId() { return ownerUserId; }
    public String getKind() { return kind; }
    public int getYear() { return year; }
    public int getSeq() { return seq; }
    public String getNumber() { return number; }
    public String getDate() { return date; }
    public String getTotal() { return total; }
    public String getClientName() { return clientName; }
    public Long getProjectId() { return projectId; }
    public Long getCreditFor() { return creditFor; }
    public String getPaid() { return paid; }
    public void setPaid(String paid) { this.paid = paid; }
    public String getCreated() { return created; }
    public String getJson() { return json; }
}
