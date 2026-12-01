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

/**
 * A client of a professional user (table {@code customers}): the document is JSON owned by the editor (frontend model/customers.js): name,
 * contact, street, postcode, city, country, vat (BE0123456789 for a company, empty for a private person), email, phone, reference.
 * Only its owner sees it.
 */
@Entity
@Table(name = "customers")
public class CustomerEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "owner_user_id", nullable = false)
    private long ownerUserId;
    @Column(nullable = false, length = 200)
    private String name;
    @Lob
    @Column(nullable = false, length = 20_000)
    private String json;
    @Column(nullable = false, length = 40)
    private String updated;

    protected CustomerEntity() {
    }

    public CustomerEntity(long ownerUserId, String name, String json, String updated) {
        this.ownerUserId = ownerUserId;
        this.name = name;
        this.json = json;
        this.updated = updated;
    }

    public Long getId() { return id; }
    public long getOwnerUserId() { return ownerUserId; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getJson() { return json; }
    public void setJson(String json) { this.json = json; }
    public String getUpdated() { return updated; }
    public void setUpdated(String updated) { this.updated = updated; }
}
