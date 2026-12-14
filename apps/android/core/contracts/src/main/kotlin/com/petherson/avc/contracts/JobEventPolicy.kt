package com.petherson.avc.contracts

import java.time.OffsetDateTime
import java.util.UUID

object JobEventPolicy {
    fun shouldNotify(status: String, occurredAt: String, enabledAtMillis: Long): Boolean {
        if (status !in setOf("succeeded", "failed", "interrupted")) return false
        val time = runCatching { OffsetDateTime.parse(occurredAt).toInstant().toEpochMilli() }.getOrNull()
            ?: return false
        return time >= enabledAtMillis
    }

    fun validCursor(after: Long, ids: List<Long>, next: Long): Boolean {
        if (after < 0 || ids.size > 100) return false
        var previous = after
        for (id in ids) {
            if (id <= previous) return false
            previous = id
        }
        return next == previous
    }

    fun canonicalJobId(id: String): String? = runCatching {
        UUID.fromString(id).toString().takeIf { it == id }
    }.getOrNull()
}
