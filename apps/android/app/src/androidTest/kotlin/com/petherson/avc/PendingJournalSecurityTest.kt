package com.petherson.avc

import androidx.test.platform.app.InstrumentationRegistry
import com.petherson.avc.platform.JournalRegressionAccess as Journal
import com.petherson.avc.platform.PendingJournalFull
import com.petherson.avc.platform.PendingJournalUnreadable
import java.util.UUID
import org.junit.After
import org.junit.Before
import org.junit.Assert.*
import org.junit.Test

class PendingJournalSecurityTest {
    private val context get()=InstrumentationRegistry.getInstrumentation().targetContext
    private val alice="00000000-0000-4000-8000-000000000101"
    private val bob="00000000-0000-4000-8000-000000000102"
    private fun key()=UUID.randomUUID().toString()
    private fun body(i:Int)="synthetic private fixture $i"
    @Before fun reset(){Journal.reset(context)}
    @After fun cleanup(){Journal.reset(context)}

    @Test fun capacityAndArchivePreserveIdentity(){
        val keys=(0 until 16).map{i->key().also{Journal.reserve(context,alice,it,body(i))}}
        try{Journal.reserve(context,alice,key(),body(16));fail("capacity bypass")}catch(_:PendingJournalFull){}
        assertFalse(Journal.plaintextPresent(context,body(0)))
        Journal.archive(context,alice,keys[0])
        assertTrue(Journal.list(context,alice).first{it.key==keys[0]}.archived)
        assertFalse(Journal.containsPrivateBody(context,alice,keys[0]))
        val (restored,existing)=Journal.reserve(context,alice,key(),body(0))
        assertTrue(existing)
        assertEquals(keys[0],restored.key)
        assertFalse(restored.archived)
        assertTrue(Journal.list(context,bob).isEmpty())
    }

    @Test fun corruptCiphertextFailsClosedButOtherAccountRemainsIsolated(){
        val bad=key()
        Journal.reserve(context,alice,bad,body(1))
        Journal.corrupt(context,alice,bad)
        val row=Journal.list(context,alice).single()
        assertEquals(bad,row.key);assertTrue(row.unreadable)
        try{Journal.reserve(context,alice,key(),body(2));fail("corruption bypass")}catch(_:PendingJournalUnreadable){}
        assertTrue(Journal.list(context,bob).isEmpty())
        assertFalse(Journal.reserve(context,bob,key(),body(2)).second)
    }

    @Test fun unavailableKeystoreDoesNotOverwriteOrRegenerate(){
        val original=key()
        Journal.reserve(context,alice,original,body(1))
        Journal.deleteKey()
        assertFalse(Journal.keyExists())
        assertEquals(original,Journal.list(context,alice).single().key)
        assertTrue(Journal.list(context,alice).single().unreadable)
        try{Journal.reserve(context,alice,key(),body(2));fail("missing key bypass")}catch(_:PendingJournalUnreadable){}
        try{Journal.reserve(context,bob,key(),body(3));fail("new key overwrote unreadable journal")}catch(_:PendingJournalUnreadable){}
        assertFalse(Journal.keyExists())
        assertTrue(Journal.list(context,bob).isEmpty())
    }
}
