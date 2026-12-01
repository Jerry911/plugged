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
 * An offerte sent to the client to sign at home (table {@code sign_requests}): whoever has the link (/?sign=token) sees the offerte as it
 * was when the link was made (the document: what the editor sends, frontend features/quote/signing.js) and can sign it once, with his
 * name and a drawn signature, until it expires.
 */
@Entity
@Table(name = "sign_requests")
public class SignRequestEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false, unique = true, length = 64)
    private String token;
    @Column(name = "owner_user_id", nullable = false)
    private long ownerUserId;
    @Column(name = "project_id", nullable = false)
    private long projectId;
    @Lob
    @Column(nullable = false, length = 2_000_000)
    private String json;
    @Column(nullable = false, length = 40)
    private String created;
    @Column(nullable = false, length = 40)
    private String expires;
    @Column(name = "signed_at", length = 40)
    private String signedAt;
    @Column(name = "signer_name", length = 100)
    private String signerName;
    /** The drawn signature, a PNG data URL. */
    @Lob
    @Column(length = 400_000)
    private String signature;

    protected SignRequestEntity() {
    }

    public SignRequestEntity(String token, long ownerUserId, long projectId, String json, String created, String expires) {
        this.token = token;
        this.ownerUserId = ownerUserId;
        this.projectId = projectId;
        this.json = json;
        this.created = created;
        this.expires = expires;
    }

    public Long getId() { return id; }
    public String getToken() { return token; }
    public long getOwnerUserId() { return ownerUserId; }
    public long getProjectId() { return projectId; }
    public String getJson() { return json; }
    public String getCreated() { return created; }
    public String getExpires() { return expires; }
    public String getSignedAt() { return signedAt; }
    public String getSignerName() { return signerName; }
    public String getSignature() { return signature; }

    public void sign(String name, String signature, String at) {
        this.signerName = name;
        this.signature = signature;
        this.signedAt = at;
    }
}
