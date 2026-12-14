package com.petherson.avc

import android.animation.ValueAnimator
import android.view.HapticFeedbackConstants
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp

internal fun motionMillis(normal:Int):Int=if(ValueAnimator.areAnimatorsEnabled())normal else 0
private enum class ActionStyle { Primary, Secondary, Tertiary, Destructive }
private val ActionShape=RoundedCornerShape(10.dp)

@Composable private fun StudioAction(
    style:ActionStyle,onClick:()->Unit,modifier:Modifier,enabled:Boolean,loading:Boolean,
    shape:Shape,padding:PaddingValues,content:@Composable RowScope.()->Unit
) {
    val c=MaterialTheme.colorScheme
    val source=remember{MutableInteractionSource()}
    val pressed by source.collectIsPressedAsState()
    val focused by source.collectIsFocusedAsState()
    val view=LocalView.current
    val active=enabled&&!loading
    val base=when(style){ActionStyle.Primary->c.primary;ActionStyle.Secondary->c.surfaceContainerHigh;ActionStyle.Tertiary->Color.Transparent;ActionStyle.Destructive->c.errorContainer}
    val text=when(style){ActionStyle.Primary->c.onPrimary;ActionStyle.Destructive->c.onErrorContainer;else->c.onSurface}
    val bg by animateColorAsState(
        if(!active)c.surfaceContainerHigh else if(pressed) androidx.compose.ui.graphics.lerp(base,if(style==ActionStyle.Primary)c.onPrimary else c.primary,.14f) else base,
        animationSpec=if(motionMillis(120)==0)snap() else tween(120),label="action-background")
    val outline=when{focused->c.primary;style==ActionStyle.Tertiary->c.outline;else->Color.Transparent}
    Row(modifier.heightIn(min=48.dp).clip(shape).background(bg)
        .border(if(focused)2.dp else 1.dp,outline,shape)
        .clickable(enabled=active,role=Role.Button,interactionSource=source,indication=null,onClick={
            if(style==ActionStyle.Primary||style==ActionStyle.Destructive)view.performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK)
            onClick()
        }).padding(padding),verticalAlignment=Alignment.CenterVertically,
        horizontalArrangement=Arrangement.Center) {
        CompositionLocalProvider(LocalContentColor provides (if(active)text else c.onSurfaceVariant)) {
            ProvideTextStyle(MaterialTheme.typography.labelLarge) {
                if(loading){CircularProgressIndicator(Modifier.size(18.dp),color=LocalContentColor.current,strokeWidth=2.dp);Spacer(Modifier.width(8.dp))}
                content()
            }
        }
    }
}
@Composable internal fun PrimaryButton(onClick:()->Unit,modifier:Modifier=Modifier,enabled:Boolean=true,loading:Boolean=false,
    shape:Shape=ActionShape,contentPadding:PaddingValues=PaddingValues(horizontal=16.dp,vertical=10.dp),content:@Composable RowScope.()->Unit)=
    StudioAction(ActionStyle.Primary,onClick,modifier,enabled,loading,shape,contentPadding,content)
@Composable internal fun SecondaryButton(onClick:()->Unit,modifier:Modifier=Modifier,enabled:Boolean=true,loading:Boolean=false,
    shape:Shape=ActionShape,contentPadding:PaddingValues=PaddingValues(horizontal=14.dp,vertical=10.dp),content:@Composable RowScope.()->Unit)=
    StudioAction(ActionStyle.Secondary,onClick,modifier,enabled,loading,shape,contentPadding,content)
@Composable internal fun TertiaryButton(onClick:()->Unit,modifier:Modifier=Modifier,enabled:Boolean=true,
    contentPadding:PaddingValues=PaddingValues(horizontal=12.dp,vertical=8.dp),content:@Composable RowScope.()->Unit)=
    StudioAction(ActionStyle.Tertiary,onClick,modifier,enabled,false,ActionShape,contentPadding,content)
@Composable internal fun DestructiveButton(onClick:()->Unit,modifier:Modifier=Modifier,enabled:Boolean=true,content:@Composable RowScope.()->Unit)=
    StudioAction(ActionStyle.Destructive,onClick,modifier,enabled,false,ActionShape,PaddingValues(horizontal=14.dp,vertical=10.dp),content)
@Composable internal fun IconButton(onClick:()->Unit,modifier:Modifier=Modifier,enabled:Boolean=true,content:@Composable ()->Unit) {
    val source=remember{MutableInteractionSource()}
    val pressed by source.collectIsPressedAsState()
    val focused by source.collectIsFocusedAsState()
    val c=MaterialTheme.colorScheme
    Box(modifier.size(48.dp).clip(ActionShape)
        .background(if(pressed)c.surfaceContainerHigh else Color.Transparent)
        .border(if(focused)2.dp else 0.dp,if(focused)c.primary else Color.Transparent,ActionShape)
        .clickable(enabled=enabled,role=Role.Button,interactionSource=source,indication=null,onClick=onClick),contentAlignment=Alignment.Center) {
        CompositionLocalProvider(LocalContentColor provides if(enabled)c.onSurface else c.onSurfaceVariant){content()}
    }
}
@Composable internal fun SelectionChip(selected:Boolean,onClick:()->Unit,label:@Composable ()->Unit,
    modifier:Modifier=Modifier,enabled:Boolean=true) {
    val c=MaterialTheme.colorScheme
    val source=remember{MutableInteractionSource()}
    val focused by source.collectIsFocusedAsState()
    val view=LocalView.current
    val color by animateColorAsState(if(!enabled)c.surfaceContainerHigh else if(selected)c.primaryContainer else c.surface,
        if(motionMillis(120)==0)snap() else tween(120),label="chip-selection")
    Box(modifier.heightIn(min=48.dp).clip(RoundedCornerShape(7.dp)).background(color)
        .border(if(focused)2.dp else 1.dp,if(focused||selected)c.primary else c.outline,RoundedCornerShape(7.dp))
        .selectable(selected=selected,enabled=enabled,role=Role.RadioButton,interactionSource=source,indication=null,onClick={view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);onClick()})
        .padding(horizontal=11.dp,vertical=8.dp),contentAlignment=Alignment.Center) {
        CompositionLocalProvider(LocalContentColor provides if(!enabled)c.onSurfaceVariant else if(selected)c.onPrimaryContainer else c.onSurface) {
            ProvideTextStyle(MaterialTheme.typography.labelMedium){label()}
        }
    }
}
@Composable internal fun <T> SegmentedControl(options:List<T>,selected:T,onSelect:(T)->Unit,label:(T)->String,modifier:Modifier=Modifier,enabled:Boolean=true) {
    Row(modifier.selectableGroup().clip(RoundedCornerShape(9.dp)).background(MaterialTheme.colorScheme.surfaceContainer)
        .padding(2.dp),horizontalArrangement=Arrangement.spacedBy(2.dp)) {
        options.forEach{item->SelectionChip(selected=item==selected,onClick={onSelect(item)},label={Text(label(item))},
            enabled=enabled,modifier=Modifier.weight(1f))}
    }
}
@Composable internal fun ActionBar(content:@Composable RowScope.()->Unit) {
    Surface(color=MaterialTheme.colorScheme.background,modifier=Modifier.fillMaxWidth()) {
        Column { HorizontalDivider(color=MaterialTheme.colorScheme.outlineVariant)
            Row(Modifier.fillMaxWidth().padding(horizontal=18.dp,vertical=8.dp),
                horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically,content=content)
        }
    }
}

internal data class ExportFooter(val enabled:Boolean,val onExport:()->Unit,val onReview:(()->Unit)?=null)
internal val LocalProductionFooter=staticCompositionLocalOf<MutableState<ExportFooter?>?>{null}

internal data class ScriptReviewFooter(val restoreEnabled:Boolean,val reviewEnabled:Boolean,val onRestore:()->Unit,val onReview:()->Unit)
internal val LocalScriptReviewFooter=staticCompositionLocalOf<MutableState<ScriptReviewFooter?>?>{null}
