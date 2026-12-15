package com.petherson.avc.contracts

/** Match Python's Unicode code-point limit; never truncate the user's instructions. */
object IdeaPrompt {
    const val MAX=3000
    fun length(value:String):Int=value.codePointCount(0,value.length)
    fun valid(value:String):Boolean=value.isNotBlank()&&length(value)<=MAX
}
