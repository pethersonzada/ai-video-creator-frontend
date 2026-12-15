package com.petherson.avc.contracts

import java.util.UUID
import org.junit.Assert.*
import org.junit.Test

class SubmissionKeysTest {
    private val id = "550e8400-e29b-41d4-a716-446655440000"

    @Test fun operationKeysAreStableAndSeparated() {
        assertEquals(SubmissionKeys.episode(id, 0), SubmissionKeys.episode(id, 0))
        assertNotEquals(SubmissionKeys.episode(id, 0), SubmissionKeys.episode(id, 1))
        assertNotEquals(SubmissionKeys.episode(id, 0), SubmissionKeys.resume(id))
        assertNotEquals(SubmissionKeys.resume(id), SubmissionKeys.resume(UUID.randomUUID().toString()))
        assertEquals(SubmissionKeys.resume(id), UUID.fromString(SubmissionKeys.resume(id)).toString())
        assertNotEquals(SubmissionKeys.newOutline(), SubmissionKeys.newOutline())
    }

    @Test fun sceneRevisionKeysRespectContentAndScope() {
        assertEquals(SubmissionKeys.scene(id,0,"luz"),SubmissionKeys.scene(id,0," luz "))
        assertNotEquals(SubmissionKeys.scene(id,0,"luz"),SubmissionKeys.scene(id,1,"luz"))
        assertNotEquals(SubmissionKeys.scene(id,0,"luz"),SubmissionKeys.scene(id,0,"câmera"))
        assertNotEquals(SubmissionKeys.scene(id,0,""),SubmissionKeys.episode(id,0))
    }

    @Test fun promptBoundaryPreservesUnicodeAndWhitespace() {
        val idea="  Instruções\n"+"🎬".repeat(2987)
        assertTrue(IdeaPrompt.valid(idea))
        assertEquals(3000,IdeaPrompt.length(idea))
        assertFalse(IdeaPrompt.valid(idea+"x"))
        assertFalse(IdeaPrompt.valid("  "))
    }

    @Test fun regenerationDoesNotOverwriteCompletedOrActiveWork() {
        assertTrue(SubmissionKeys.canRegenerate("failed","episode"))
        assertTrue(SubmissionKeys.canRegenerate("interrupted","outline"))
        assertFalse(SubmissionKeys.canRegenerate("succeeded","episode"))
        assertFalse(SubmissionKeys.canRegenerate("running","episode"))
        assertFalse(SubmissionKeys.canRegenerate("failed","storyboard"))
    }

    @Test fun onlyExplicitRetryableTerminalStatesCanResume() {
        assertTrue(SubmissionKeys.canResume("interrupted", null, 1))
        assertTrue(SubmissionKeys.canResume("failed", "provider_timeout", 1))
        assertFalse(SubmissionKeys.canResume("failed", "auth_failed", 1))
        assertFalse(SubmissionKeys.canResume("failed", "provider_timeout", 2))
        assertFalse(SubmissionKeys.canResume("running", "network", 1))
        assertFalse(SubmissionKeys.canResume("cancelled", null, 1))
        assertFalse(SubmissionKeys.canResume("succeeded", null, 1))
    }
}
