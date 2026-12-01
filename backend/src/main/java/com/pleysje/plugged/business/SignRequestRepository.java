// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
package com.pleysje.plugged.business;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

/** The offertes sent to sign. */
public interface SignRequestRepository extends JpaRepository<SignRequestEntity, Long> {
    Optional<SignRequestEntity> findByToken(String token);

    List<SignRequestEntity> findByOwnerUserIdAndProjectIdOrderByIdDesc(long ownerUserId, long projectId);

    List<SignRequestEntity> findByOwnerUserId(long ownerUserId);

    long countByOwnerUserIdAndSignedAtIsNull(long ownerUserId);
}
