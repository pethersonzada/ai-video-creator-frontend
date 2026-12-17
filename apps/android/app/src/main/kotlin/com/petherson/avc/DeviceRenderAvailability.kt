package com.petherson.avc

// A failed server render must not hide a healthy, independently available
// on-device render path. Unknown states and concurrent work fail closed.
internal fun canOfferDeviceRender(available: Boolean, state: String?, active: Boolean, exportable: Boolean): Boolean =
    available && !active && !exportable && (state == null || state in setOf("failed", "interrupted", "cancelled"))
