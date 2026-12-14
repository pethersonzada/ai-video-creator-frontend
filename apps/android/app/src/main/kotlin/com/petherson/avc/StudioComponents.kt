package com.petherson.avc

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.tooling.preview.Preview

@Composable internal fun SectionTitle(text:String,modifier:Modifier=Modifier) {
    Text(text,modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
}
@Composable internal fun StudioRow(title:String,subtitle:String?=null,icon:ImageVector=Icons.Default.PlayArrow,
    onClick:()->Unit,modifier:Modifier=Modifier) {
    Row(modifier.fillMaxWidth().heightIn(min=LayoutTokens.row)
        .clickable(role=Role.Button,onClick=onClick).padding(vertical=10.dp),
        verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)) {
        Surface(shape=MaterialTheme.shapes.small,color=MaterialTheme.colorScheme.surfaceContainerHigh,modifier=Modifier.size(40.dp)) {
            Box(contentAlignment=Alignment.Center){Icon(icon,null,tint=MaterialTheme.colorScheme.onSurfaceVariant)}
        }
        Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(3.dp)) {
            Text(title,style=MaterialTheme.typography.titleMedium,maxLines=2,overflow=TextOverflow.Ellipsis)
            subtitle?.let{Text(it,style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)}
        }
        Icon(Icons.Default.KeyboardArrowRight,null,tint=MaterialTheme.colorScheme.onSurfaceVariant)
    }
    HorizontalDivider(color=MaterialTheme.colorScheme.outlineVariant)
}
@Composable internal fun EmptyStudio(title:String,detail:String,modifier:Modifier=Modifier) {
    Column(modifier.fillMaxWidth().padding(vertical=24.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
        FilmMark()
        Text(title,style=MaterialTheme.typography.titleLarge)
        Text(detail,color=MaterialTheme.colorScheme.onSurfaceVariant,style=MaterialTheme.typography.bodyMedium)
    }
}
@Composable internal fun StudioTimeline(stage:String?,modifier:Modifier=Modifier) {
    val labels=listOf("Roteiro","Cenas","Vídeo")
    val step=when(stage){"episode","scene","storyboard"->1;"render"->2;else->0}
    Row(modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp)) {
        labels.forEachIndexed { i,label ->
            Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(6.dp)) {
                Box(Modifier.fillMaxWidth().height(4.dp).clip(MaterialTheme.shapes.small)
                    .background(if(i<=step)MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant))
                Text(label,style=MaterialTheme.typography.labelMedium,color=if(i==step)MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}
@Composable internal fun FilmMark(modifier:Modifier=Modifier) {
    val color=MaterialTheme.colorScheme.primary
    Canvas(modifier.size(44.dp)) {
        val w=size.width;val h=size.height
        drawRoundRect(color,topLeft=Offset(w*.12f,h*.16f),size=Size(w*.76f,h*.68f),
            cornerRadius=androidx.compose.ui.geometry.CornerRadius(w*.1f),style=androidx.compose.ui.graphics.drawscope.Stroke(w*.065f))
        val path=androidx.compose.ui.graphics.Path().apply{moveTo(w*.43f,h*.34f);lineTo(w*.68f,h*.50f);lineTo(w*.43f,h*.66f);close()}
        drawPath(path,color)
        for(x in listOf(.23f,.72f)) for(y in listOf(.28f,.48f,.68f)) drawRect(color,Offset(w*x,h*y),Size(w*.065f,h*.065f))
    }
}
@Preview(showBackground=true)
@Preview(showBackground=true,uiMode=android.content.res.Configuration.UI_MODE_NIGHT_YES)
@Composable private fun StudioComponentsPreview(){AtelierTheme{Surface{Column(Modifier.padding(20.dp)){StudioTimeline("episode");StudioRow("A estação na chuva","Storyboard pronto",onClick={});EmptyStudio("Nenhum vídeo","Crie um roteiro para começar.")}}}}

@Composable internal fun ProductionCover(title:String,detail:String,stage:String?,onClick:()->Unit) {
    val palette=MaterialTheme.colorScheme
    Surface(color=palette.surfaceContainerHigh,shape=MaterialTheme.shapes.large,modifier=Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)) {
                Surface(color=palette.primaryContainer,shape=MaterialTheme.shapes.medium,modifier=Modifier.width(72.dp).height(88.dp)) {
                    Box(contentAlignment=Alignment.Center){FilmMark()}
                }
                Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)) {
                    Text("PRODUÇÃO",style=MaterialTheme.typography.labelMedium,color=palette.primary)
                    Text(title,style=MaterialTheme.typography.titleLarge,maxLines=3,overflow=TextOverflow.Ellipsis)
                    Text(detail,style=MaterialTheme.typography.bodySmall,color=palette.onSurfaceVariant)
                }
            }
            StudioTimeline(stage)
            Button(onClick=onClick,modifier=Modifier.fillMaxWidth(),shape=MaterialTheme.shapes.medium){Icon(Icons.Default.PlayArrow,null);Spacer(Modifier.width(8.dp));Text("Abrir produção")}
        }
    }
}
