// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
package com.pleysje.plugged.business;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

/** The clients of the professional users. */
public interface CustomerRepository extends JpaRepository<CustomerEntity, Long> {
    List<CustomerEntity> findByOwnerUserIdOrderByNameAsc(long ownerUserId);

    long countByOwnerUserId(long ownerUserId);
}
