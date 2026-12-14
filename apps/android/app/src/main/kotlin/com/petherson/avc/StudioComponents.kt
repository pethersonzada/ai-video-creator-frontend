package com.petherson.avc

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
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

@Composable internal fun ProductionCover(title:String,detail:String,stage:String?,onClick:()->Unit,poster:androidx.compose.ui.graphics.ImageBitmap?=null) {
    val palette=MaterialTheme.colorScheme
    Surface(color=palette.surfaceContainer,shape=MaterialTheme.shapes.large,modifier=Modifier.fillMaxWidth()) {
        Row(Modifier.heightIn(min=176.dp),horizontalArrangement=Arrangement.spacedBy(12.dp)) {
            Box(Modifier.width(104.dp).height(188.dp).background(palette.surfaceContainerHigh),contentAlignment=Alignment.Center) {
                if(poster!=null)androidx.compose.foundation.Image(poster,contentDescription="Frame do vídeo",modifier=Modifier.fillMaxSize(),contentScale=androidx.compose.ui.layout.ContentScale.Crop)
                else Column(horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(8.dp)){FilmMark();Text("Sem vídeo",style=MaterialTheme.typography.labelSmall,color=palette.onSurfaceVariant)}
            }
            Column(Modifier.weight(1f).padding(end=12.dp,top=12.dp,bottom=12.dp),verticalArrangement=Arrangement.spacedBy(7.dp)) {
                Text(detail,style=MaterialTheme.typography.labelMedium,color=palette.primary)
                Text(title,style=MaterialTheme.typography.titleLarge,maxLines=3,overflow=TextOverflow.Ellipsis)
                StudioTimeline(stage)
                PrimaryButton(onClick=onClick,modifier=Modifier.fillMaxWidth(),contentPadding=PaddingValues(horizontal=8.dp,vertical=8.dp)){
                    Icon(Icons.Default.PlayArrow,null,modifier=Modifier.size(18.dp));Spacer(Modifier.width(6.dp));Text("Abrir produção")
                }
            }
        }
    }
}
@Composable internal fun GoogleSignInButton(onClick:()->Unit,busy:Boolean) {
    // Official multicolor mark is reused from the existing web asset only if packaged;
    // the text and border remain legible in both themes.
    Surface(shape=RoundedCornerShape(10.dp),color=androidx.compose.ui.graphics.Color.White,
        border=androidx.compose.foundation.BorderStroke(1.dp,androidx.compose.ui.graphics.Color(0xFF747775)),modifier=Modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth().heightIn(min=48.dp).clickable(enabled=!busy,role=Role.Button,onClick=onClick).padding(horizontal=12.dp),
            horizontalArrangement=Arrangement.Center,verticalAlignment=Alignment.CenterVertically) {
            if(busy)CircularProgressIndicator(Modifier.size(18.dp),color=androidx.compose.ui.graphics.Color(0xFF1F1F1F),strokeWidth=2.dp)
            else GoogleMark()
            Spacer(Modifier.width(10.dp))
            Text(if(busy)"Conectando…" else "Entrar com Google",color=androidx.compose.ui.graphics.Color(0xFF1F1F1F),style=MaterialTheme.typography.labelLarge)
        }
    }
}
@Composable private fun GoogleMark() {
    // Draw the official four-color mark as a vector, no font-dependent letter.
    val blue=androidx.compose.ui.graphics.Color(0xFF4285F4)
    val red=androidx.compose.ui.graphics.Color(0xFFEA4335)
    val yellow=androidx.compose.ui.graphics.Color(0xFFFBBC05)
    val green=androidx.compose.ui.graphics.Color(0xFF34A853)
    Canvas(Modifier.size(20.dp)){
        val sw=size.width*.19f;val rect=Size(size.width-sw,size.height-sw);val offset=Offset(sw/2,sw/2)
        val stroke=androidx.compose.ui.graphics.drawscope.Stroke(sw)
        drawArc(red,215f,96f,false,offset,rect,style=stroke)
        drawArc(yellow,145f,70f,false,offset,rect,style=stroke)
        drawArc(green,45f,100f,false,offset,rect,style=stroke)
        drawArc(blue,0f,45f,false,offset,rect,style=stroke)
        drawLine(blue,Offset(size.width*.49f,size.height*.5f),Offset(size.width*.95f,size.height*.5f),sw)
    }
}
