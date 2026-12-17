package com.petherson.avc

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DeviceRenderAvailabilityTest {
    @Test fun allowsNewAndRecoverableJobs() {
        for (state in listOf(null, "failed", "interrupted", "cancelled"))
            assertTrue(canOfferDeviceRender(true, state, false, false))
    }

    @Test fun rejectsConcurrentCompletedOrUnknownJobs() {
        for (state in listOf("queued", "running", "cancel_requested", "completed", "unknown"))
            assertFalse(canOfferDeviceRender(true, state, false, false))
        assertFalse(canOfferDeviceRender(true, "failed", true, false))
        assertFalse(canOfferDeviceRender(true, "failed", false, true))
        assertFalse(canOfferDeviceRender(false, "failed", false, false))
    }
}
