package com.hevyclone.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.talktofit.exerciseplayer.Exercise
import app.talktofit.exerciseplayer.ExercisePlayer
import app.talktofit.exerciseplayer.ExerciseSex
import app.talktofit.exerciseplayer.ExerciseTheme
import com.hevyclone.app.data.Exercise3DMap
import com.hevyclone.app.data.Exercise3DRepo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Interactive 3D exercise animation card (Hevy-style, powered by TalktoFit 3D Exercises).
 * Falls back transparently to [AnimatedDemo] when an exercise has no 3D clip or is offline/uncached.
 */
@Composable
fun Exercise3DCard(
    exerciseName: String,
    muscle: String,
    showMistakes: Boolean = false,
) {
    val ctx = LocalContext.current
    val has3D = remember(exerciseName) { Exercise3DMap.idFor(exerciseName) != null }
    if (!has3D) {
        AnimatedDemo(muscle)
        return
    }

    var exercise by remember(exerciseName) { mutableStateOf<Exercise?>(null) }
    var loading by remember(exerciseName) { mutableStateOf(true) }
    var failed by remember(exerciseName) { mutableStateOf(false) }
    var retryKey by remember(exerciseName) { mutableStateOf(0) }

    var playing by remember { mutableStateOf(true) }
    var slow by remember { mutableStateOf(false) }
    var sex by remember { mutableStateOf(Exercise3DRepo.preferredSex(ctx)) }
    var selectedMistake by remember(exerciseName) { mutableStateOf<Exercise.Mistake?>(null) }
    var selectedMuscle by remember(exerciseName) { mutableStateOf(0) }

    val library = remember { Exercise3DRepo.library(ctx) }

    LaunchedEffect(exerciseName, retryKey) {
        loading = true
        failed = false
        val resolved = withContext(Dispatchers.IO) {
            runCatching { Exercise3DRepo.resolve(ctx, exerciseName) }.getOrNull()
        }
        if (resolved == null) {
            failed = true
            loading = false
        } else {
            exercise = resolved
        }
    }

    if (failed) {
        Column {
            AnimatedDemo(muscle)
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 2.dp),
                horizontalArrangement = Arrangement.End,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(C.Card2)
                        .clickable { retryKey++ }
                        .padding(horizontal = 10.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Rounded.Refresh, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(14.dp))
                    Spacer(Modifier.width(4.dp))
                    Text(
                        L10n.s("Retry 3D", "Réessayer 3D"),
                        color = MaterialTheme.colorScheme.primary,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
        return
    }

    AppCard {
        Column(Modifier.fillMaxWidth()) {
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(250.dp)
                    .background(Color(0xFF101012)),
                contentAlignment = Alignment.Center,
            ) {
                val ex = exercise
                if (ex != null) {
                    ExercisePlayer(
                        exercise = ex,
                        library = library,
                        modifier = Modifier.fillMaxSize(),
                        sex = sex,
                        playing = playing,
                        speed = if (slow) 0.5f else 1f,
                        mistake = selectedMistake,
                        wrong = selectedMistake != null,
                        muscle = selectedMuscle,
                        theme = ExerciseTheme.DARKEST,
                        accent = Color(0xFFFF5A4E),
                        onReady = { loading = false },
                        onMuscle = { selectedMuscle = it },
                        onError = {
                            loading = false
                            failed = true
                        },
                    )
                }
                if (loading) {
                    CircularProgressIndicator(
                        color = MaterialTheme.colorScheme.primary,
                        strokeWidth = 2.5.dp,
                        modifier = Modifier.size(28.dp),
                    )
                }
                // Top-left 3D badge + hint
                Box(
                    Modifier
                        .align(Alignment.TopStart)
                        .padding(10.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color(0xAA111113))
                        .padding(horizontal = 9.dp, vertical = 4.dp),
                ) {
                    val activeMuscleLabel = if (selectedMuscle > 0 && ex != null && selectedMuscle <= ex.muscles.size) {
                        ex.muscles[selectedMuscle - 1].name
                    } else {
                        L10n.s("3D · Drag to rotate", "3D · Glisser pour tourner")
                    }
                    Text(
                        activeMuscleLabel,
                        color = Color(0xFFD4D4D8),
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                // Bottom-left speed & body toggle
                Row(
                    Modifier
                        .align(Alignment.BottomStart)
                        .padding(10.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Box(
                        Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (slow) MaterialTheme.colorScheme.primary else Color(0xCC1C1C1F))
                            .clickable { slow = !slow }
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                    ) {
                        Text(
                            if (slow) "0.5×" else "1×",
                            color = if (slow) MaterialTheme.colorScheme.onPrimary else Color.White,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                    Box(
                        Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(Color(0xCC1C1C1F))
                            .clickable {
                                val next = if (sex == ExerciseSex.MALE) ExerciseSex.FEMALE else ExerciseSex.MALE
                                sex = next
                                loading = true
                                Exercise3DRepo.setPreferredSex(ctx, next)
                            }
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                    ) {
                        Text(
                            if (sex == ExerciseSex.MALE) L10n.s("Male", "Homme") else L10n.s("Female", "Femme"),
                            color = Color.White,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
                // Bottom-right play/pause
                IconButton(
                    onClick = { playing = !playing },
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(10.dp)
                        .size(38.dp)
                        .clip(CircleShape)
                        .background(Color(0xCC1C1C1F)),
                ) {
                    Icon(
                        if (playing) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                        null,
                        tint = Color.White,
                        modifier = Modifier.size(19.dp),
                    )
                }
            }
            // Optional common mistakes selector (Instructions tab)
            val mistakes = exercise?.mistakes.orEmpty()
            if (showMistakes && mistakes.isNotEmpty()) {
                LazyRow(
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    item {
                        val isGood = selectedMistake == null
                        Box(
                            Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (isGood) MaterialTheme.colorScheme.primary.copy(alpha = 0.18f) else C.Card2)
                                .border(
                                    1.dp,
                                    if (isGood) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline,
                                    RoundedCornerShape(999.dp),
                                )
                                .clickable { selectedMistake = null }
                                .padding(horizontal = 12.dp, vertical = 6.dp),
                        ) {
                            Text(
                                L10n.s("Good form", "Bonne forme"),
                                color = if (isGood) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                    items(mistakes) { m ->
                        val active = selectedMistake?.id == m.id
                        Box(
                            Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (active) MaterialTheme.colorScheme.error.copy(alpha = 0.18f) else C.Card2)
                                .border(
                                    1.dp,
                                    if (active) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.outline,
                                    RoundedCornerShape(999.dp),
                                )
                                .clickable { selectedMistake = if (active) null else m }
                                .padding(horizontal = 12.dp, vertical = 6.dp),
                        ) {
                            Text(
                                "⚠ ${m.label}",
                                color = if (active) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }
        }
    }
}
