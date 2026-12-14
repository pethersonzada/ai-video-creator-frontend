package com.petherson.avc.contracts

import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.*
import org.junit.Test

class AuthenticatedPayloadTest {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true; explicitNulls = false }

    @Test fun accountStatusAndProjects() {
        val account = json.decodeFromString<Account>(
            """{"accountId":"42","username":"fixture","admin":false,"storyboardImport":true}"""
        )
        assertEquals("42", account.accountId)
        val projects = json.decodeFromString<List<ProjectSummary>>(
            """[{"id":12,"title":"Eclipse","createdAt":"2026-01-01T00:00:00Z"}]"""
        )
        assertEquals(12L, projects.single().id)
    }

    @Test fun outlinePayloadMatchesProductionSchema() {
        val request = ProductionRequest(operation = "outline", category = "science", theme = "Eclipse")
        val payload = json.parseToJsonElement(json.encodeToString(request)).jsonObject
        assertTrue(payload.keys.containsAll(listOf("theme", "parts", "genre", "duration", "target")))
        assertFalse(payload.keys.any { it in setOf("token", "password", "episode", "board", "outline") })
    }

    @Test fun jobsAndProvidersPreserveServerMetadata() {
        val job = json.decodeFromString<JobSnapshot>(
            """{"id":"fixture","provider":"multi","status":"cancel_requested","stage":"episode","attempt":1}"""
        )
        assertEquals("episode", job.stage)
        assertEquals(1, job.attempt)
        assertFalse(job.terminal)
        val provider = json.decodeFromString<ProviderState>(
            """{"id":"cerebras","trial_until":"2027-01-15T00:00:00Z","configured":true}"""
        )
        assertEquals("2027-01-15T00:00:00Z", provider.trial_until)
    }
}
