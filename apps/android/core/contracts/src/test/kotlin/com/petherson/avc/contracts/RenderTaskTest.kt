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
    @Test fun actualFrameProgressIsNotOverallCompletion() {
        val json=Json { ignoreUnknownKeys=true }
        val task=json.decodeFromString<RenderTask>("""{"id":"test","profile":"cinema-720","state":"running","phase":"rendering","processedFrames":30,"plannedFrames":60,"elapsedSeconds":17}""")
        assertEquals(0.5f,task.frameFraction!!,0.0001f)
        assertEquals(0,task.frames)
        assertEquals(0,task.validatedFrames)
        assertEquals(17L,task.elapsedSeconds!!)
        assertFalse(task.exportable)
        assertNull(task.copy(phase="encoding",processedFrames=60).frameFraction)
        assertNull(task.copy(phase="validation").frameFraction)
        assertNull(task.copy(processedFrames=61).frameFraction)
        assertNull(task.copy(plannedFrames=0).frameFraction)
        val legacy=json.decodeFromString<RenderTask>("""{"id":"test","profile":"cinema-720","state":"running","frames":30,"total":60}""")
        assertNull(legacy.phase)
        assertNull(legacy.frameFraction)
        assertNull(legacy.elapsedSeconds)
    }
    @Test fun previousCapabilitiesDoNotPermitBlindReconciliationRetry() {
        val json=Json { ignoreUnknownKeys=true }
        val old=json.decodeFromString<ProductionCapabilities>("""{"contract":"v1","maxParts":8,"targets":["auto"],"budgetUsd":0,"taskRecovery":{"render":true,"voice":true,"idempotency":true}}""")
        assertFalse(old.taskRecovery!!.idempotencyLookup)
        assertFalse(old.taskRecovery!!.renderPhases)
        val revised=json.decodeFromString<ProductionCapabilities>("""{"contract":"v1","maxParts":8,"targets":["auto"],"budgetUsd":0,"taskRecovery":{"idempotencyLookup":true,"renderPhases":true}}""")
        assertTrue(revised.taskRecovery!!.idempotencyLookup)
        assertTrue(revised.taskRecovery!!.renderPhases)
    }
}
