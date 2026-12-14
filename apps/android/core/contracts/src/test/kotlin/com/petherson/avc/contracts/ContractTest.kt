package com.petherson.avc.contracts
import kotlinx.serialization.json.Json
import org.junit.Assert.*
import org.junit.Test
class ContractTest {
    private val json = Json { ignoreUnknownKeys = true }
    @Test fun jobWireFormat() {
        val job = json.decodeFromString<JobSnapshot>("""{"id":"fixture","provider":"multi","model":null,"status":"running","errorCode":null,"createdAt":"2026-01-01T00:00:00Z"}""")
        assertFalse(job.terminal)
        assertTrue(job.copy(status = "interrupted").terminal)
        assertTrue(job.copy(status = "succeeded").terminal)
    }
    @Test fun secretsRedactedInDebugRepresentations() {
        assertFalse(AuthResult("fixture-secret","fixture").toString().contains("fixture-secret"))
        assertFalse(ProviderConfig("fixture-secret", emptyList()).toString().contains("fixture-secret"))
        assertFalse(LoginRequest("fixture","fixture-secret").toString().contains("fixture-secret"))
    }
}
