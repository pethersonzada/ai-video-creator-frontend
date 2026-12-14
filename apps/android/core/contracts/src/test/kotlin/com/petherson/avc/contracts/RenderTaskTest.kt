package com.petherson.avc.contracts
import kotlinx.serialization.json.Json
import org.junit.Assert.*
import org.junit.Test

class RenderTaskTest {
    @Test fun onlyVerifiedCompleteMediaCanBeExported() {
        val result = RenderTask("id","cinema-720","completed",bytes=123L,digest="a".repeat(64))
        assertTrue(result.exportable)
        assertFalse(result.copy(state="running").exportable)
        assertFalse(result.copy(digest=null).exportable)
        assertFalse(result.copy(bytes=0).exportable)
        assertFalse(result.copy(bytes=134217729L).exportable)
        assertTrue(result.copy(state="cancel_requested").active)
        assertFalse(result.active)
    }
    @Test fun olderServersDoNotAdvertiseRendering() {
        val json = Json { ignoreUnknownKeys = true }
        val cap = json.decodeFromString<ProductionCapabilities>("""{"contract":"v1","maxParts":8,"targets":["auto"],"budgetUsd":0}""")
        assertNull(cap.taskRecovery)
    }
}
