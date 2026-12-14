package com.petherson.avc

import androidx.test.platform.app.InstrumentationRegistry
import com.petherson.avc.platform.JournalTestAccess
import org.junit.Assert.*
import org.junit.Test

/** The CI invokes each method in a separate instrumentation process, with force-stop between. */
class PendingJournalProcessTest {
    private val context get()=InstrumentationRegistry.getInstrumentation().targetContext
    private val alice="00000000-0000-4000-8000-000000000101"
    private val bob="00000000-0000-4000-8000-000000000102"
    private val key="00000000-0000-4000-8000-000000000103"
    private val alternative="00000000-0000-4000-8000-000000000104"
    private val job="00000000-0000-4000-8000-000000000105"
    private val body="""{"operation":"outline","category":"suspense","theme":"synthetic journal process test"}"""

    @Test fun seed(){
        assertTrue(JournalTestAccess.list(context,alice).isEmpty())
        val reserved=JournalTestAccess.reserve(context,alice,key,body)
        assertEquals(key,reserved.key)
        assertNull(reserved.jobId)
        assertTrue(JournalTestAccess.list(context,bob).isEmpty())
        val raw=context.getSharedPreferences("avc_pending_production_v1",0).all
        assertTrue(raw.isNotEmpty())
        assertFalse(raw.values.any{it.toString().contains("synthetic journal process test")})
    }

    @Test fun recover(){
        val pending=JournalTestAccess.list(context,alice).single()
        assertEquals(key,pending.key)
        assertNull(pending.jobId)
        assertTrue(JournalTestAccess.list(context,bob).isEmpty())
        assertEquals(key,JournalTestAccess.reserve(context,alice,alternative,body).key)
        JournalTestAccess.confirmed(context,alice,key,job)
        assertEquals(job,JournalTestAccess.list(context,alice).single().jobId)
        JournalTestAccess.acknowledge(context,bob,job)
        assertEquals(job,JournalTestAccess.list(context,alice).single().jobId)
        JournalTestAccess.acknowledge(context,alice,job)
        assertTrue(JournalTestAccess.list(context,alice).isEmpty())
    }
}
