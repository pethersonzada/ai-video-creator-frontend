package com.petherson.avc.contracts

import java.time.Instant
import org.junit.Assert.*
import org.junit.Test

class JobEventPolicyTest {
    private val enabled = Instant.parse("2026-12-14T00:00:00Z").toEpochMilli()

    @Test fun onlyNewTerminalEventsNotify() {
        assertTrue(JobEventPolicy.shouldNotify("succeeded", "2026-12-14T00:00:01Z", enabled))
        assertTrue(JobEventPolicy.shouldNotify("failed", "2026-12-13T21:00:01-03:00", enabled))
        assertTrue(JobEventPolicy.shouldNotify("interrupted", "2026-12-14T00:00:01Z", enabled))
        assertFalse(JobEventPolicy.shouldNotify("succeeded", "2026-12-13T23:59:59Z", enabled))
        assertFalse(JobEventPolicy.shouldNotify("queued", "2026-12-14T00:00:01Z", enabled))
        assertFalse(JobEventPolicy.shouldNotify("failed", "invalid", enabled))
    }

    @Test fun cursorCannotMoveBackwardsOrSkipEvents() {
        assertTrue(JobEventPolicy.validCursor(10, listOf(12L, 15L), 15))
        assertTrue(JobEventPolicy.validCursor(10, emptyList(), 10))
        assertFalse(JobEventPolicy.validCursor(10, listOf(10L), 10))
        assertFalse(JobEventPolicy.validCursor(10, listOf(12L, 11L), 11))
        assertFalse(JobEventPolicy.validCursor(10, listOf(12L), 99))
        assertFalse(JobEventPolicy.validCursor(0, (1L..101L).toList(), 101))
    }
}
