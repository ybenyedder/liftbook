package com.hevyclone.app.data

import android.content.Context
import app.talktofit.exerciseplayer.Exercise
import app.talktofit.exerciseplayer.ExerciseLibrary
import app.talktofit.exerciseplayer.ExerciseSex
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap

/**
 * On-demand cached loader for TalktoFit 3D exercise clips, rigs, skins and equipment.
 * Downloads each required file once (~160 KB per clip) and persists it under filesDir/ttf3d/.
 */
object Exercise3DRepo {
    private const val PREFS = "liftbook_3d_prefs"
    private const val KEY_SEX = "sex"

    @Volatile private var libraryInstance: ExerciseLibrary? = null
    @Volatile private var catalogById: Map<String, Exercise>? = null
    private val locks = ConcurrentHashMap<String, Any>()

    fun preferredSex(context: Context): ExerciseSex {
        val raw = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_SEX, "male")
        return if (raw == "female") ExerciseSex.FEMALE else ExerciseSex.MALE
    }

    fun setPreferredSex(context: Context, sex: ExerciseSex) {
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(KEY_SEX, if (sex == ExerciseSex.FEMALE) "female" else "male").apply()
    }

    fun library(context: Context): ExerciseLibrary {
        libraryInstance?.let { return it }
        synchronized(this) {
            libraryInstance?.let { return it }
            val cacheDir = File(context.applicationContext.filesDir, "ttf3d").apply { mkdirs() }
            val lib = ExerciseLibrary { relPath -> fetchCached(cacheDir, relPath) }
            libraryInstance = lib
            return lib
        }
    }

    /**
     * Resolves the TalktoFit 3D [Exercise] for a Liftbook exercise name.
     * Must be called off the main thread (reads/downloads catalog.json on first call).
     */
    @Throws(IOException::class)
    fun resolve(context: Context, liftbookName: String): Exercise? {
        val id = Exercise3DMap.idFor(liftbookName) ?: return null
        val map = catalogById ?: synchronized(this) {
            catalogById ?: library(context).exercises().associateBy { it.id }.also { catalogById = it }
        }
        return map[id]
    }

    private fun fetchCached(cacheDir: File, relPath: String): ByteArray {
        val clean = relPath.trimStart('/')
        require(!clean.contains("..")) { "Invalid path: $relPath" }
        val target = File(cacheDir, clean)
        if (target.isFile && target.length() > 0L) {
            return target.readBytes()
        }
        val lock = locks.computeIfAbsent(clean) { Any() }
        synchronized(lock) {
            if (target.isFile && target.length() > 0L) {
                return target.readBytes()
            }
            val bytes = downloadWithFallback(clean)
            target.parentFile?.mkdirs()
            val tmp = File(target.parentFile, "${target.name}.tmp")
            tmp.writeBytes(bytes)
            if (!tmp.renameTo(target)) {
                target.writeBytes(bytes)
                tmp.delete()
            }
            return bytes
        }
    }

    private fun downloadWithFallback(relPath: String): ByteArray {
        val urls = listOf(
            "${Exercise3DMap.BASE_URL}/$relPath",
            "${Exercise3DMap.FALLBACK_URL}/$relPath",
        )
        var lastError: IOException? = null
        for (u in urls) {
            try {
                val conn = (URL(u).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 10_000
                    readTimeout = 15_000
                    instanceFollowRedirects = true
                    requestMethod = "GET"
                }
                try {
                    val code = conn.responseCode
                    if (code in 200..299) {
                        return conn.inputStream.use { it.readBytes() }
                    }
                    lastError = IOException("HTTP $code for $u")
                } finally {
                    conn.disconnect()
                }
            } catch (e: IOException) {
                lastError = e
            }
        }
        throw lastError ?: IOException("Unable to download $relPath")
    }
}
