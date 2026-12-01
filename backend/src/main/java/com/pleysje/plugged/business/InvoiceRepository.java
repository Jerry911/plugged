// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
package com.pleysje.plugged.business;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

/** The issued invoices and creditnota's. */
public interface InvoiceRepository extends JpaRepository<InvoiceEntity, Long> {
    List<InvoiceEntity> findByOwnerUserIdOrderByYearDescKindAscSeqDesc(long ownerUserId);

    List<InvoiceEntity> findByOwnerUserIdAndProjectIdOrderByIdAsc(long ownerUserId, long projectId);

    /** The last one of a series (kind and year): the next gets its number + 1 and may not be dated before it. */
    Optional<InvoiceEntity> findFirstByOwnerUserIdAndKindAndYearOrderBySeqDesc(long ownerUserId, String kind, int year);

    List<InvoiceEntity> findByOwnerUserId(long ownerUserId);
}
