package com.petherson.avc
import android.net.Uri
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.petherson.avc.platform.GoogleReturn
import com.petherson.avc.platform.GoogleProofStore
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
@RunWith(AndroidJUnit4::class)
class GoogleProtocolTest {
    @Test fun onlyExactHttpsReturnIsAccepted() {
        val state="a".repeat(43)
        val url="https://"+GoogleReturn.HOST+GoogleReturn.PATH+"?state="+state+"&code=fixture"
        assertNotNull(GoogleReturn.parse(Uri.parse(url)))
        assertNotNull(GoogleReturn.parse(Uri.parse("avc-google://oauth/return?state="+state+"&code=fixture")))
        assertNull(GoogleReturn.parse(Uri.parse("avc-google://other/return?state="+state+"&code=fixture")))
        for(bad in listOf(url.replace("https:","http:"),url.replace(GoogleReturn.HOST,"example.invalid"),url+"&state="+state,url+"#fragment",url+"&extra=1",url.replace("/android-oauth-return.html","/other"))){
            assertNull(GoogleReturn.parse(Uri.parse(bad)))
        }
    }
    @Test fun proofIsEncryptedAndSingleUse() {
        val ctx=InstrumentationRegistry.getInstrumentation().targetContext
        assertEquals("com.petherson.avc.nativepreview",ctx.packageName)
        val store=GoogleProofStore(ctx);val state="a".repeat(43);val browser="b".repeat(64)
        try{
            store.save(GoogleProofStore.Proof(state,browser,true,2000))
            assertFalse(ctx.getSharedPreferences("avc_native_google_proof_v1",0).getString("sealed","").orEmpty().contains(browser))
            assertNull(store.take("z".repeat(43),1000))
            assertEquals(browser,store.take(state,1000)?.browser)
            assertNull(store.take(state,1000))
            store.save(GoogleProofStore.Proof(state,browser,false,2000))
            assertNull(store.take(state,2001))
        }finally{store.clear()}
    }
}
