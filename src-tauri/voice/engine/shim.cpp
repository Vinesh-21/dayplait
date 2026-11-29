// Dayplait's whole interface to the speech engine. The engine's own parameter structures stay on
// this side, so the compiler keeps them right when the engine is updated. The Rust declarations in
// ../src/engine.rs must match these functions.
#include "whisper.h"
#include "ggml.h"

// Without optimisation the engine is many times too slow, and nothing else would show it. NDEBUG
// stands for the release settings with Microsoft's compiler, which says nothing about optimisation.
#if (defined(__GNUC__) && !defined(__OPTIMIZE__)) || (defined(_MSC_VER) && !defined(NDEBUG))
#error "the speech engine must be built with optimisation"
#endif

namespace {

// The engine's messages can contain recognised words, so none are printed or kept.
void quiet(enum ggml_log_level, const char *, void *) {}

}  // namespace

extern "C" {

// Returns null when the file cannot be loaded.
void * dp_engine_load(const char * model_path, bool use_gpu) {
    try {
        whisper_log_set(quiet, nullptr);
        ggml_log_set(quiet, nullptr);
        whisper_context_params params = whisper_context_default_params();
        params.use_gpu = use_gpu;
        return whisper_init_from_file_with_params(model_path, params);
    } catch (...) {
        return nullptr;
    }
}

// Transcribes English speech given as 16 kHz mono samples. Returns 0 on success.
int dp_engine_transcribe(void * engine, const float * samples, int count, int threads) {
    try {
        whisper_full_params params = whisper_full_default_params(WHISPER_SAMPLING_GREEDY);
        params.n_threads        = threads;
        params.language         = "en";
        params.translate        = false;
        params.no_context       = true;
        params.no_timestamps    = true;
        params.print_special    = false;
        params.print_progress   = false;
        params.print_realtime   = false;
        params.print_timestamps = false;
        // this mode writes data made from the recording to a file
        params.debug_mode       = false;
        return whisper_full(static_cast<whisper_context *>(engine), params, samples, count);
    } catch (...) {
        return -1;
    }
}

int dp_engine_segment_count(void * engine) {
    return whisper_full_n_segments(static_cast<whisper_context *>(engine));
}

// The text belongs to the engine and is valid until the next transcription or until it is freed.
const char * dp_engine_segment_text(void * engine, int index) {
    return whisper_full_get_segment_text(static_cast<whisper_context *>(engine), index);
}

void dp_engine_free(void * engine) {
    whisper_free(static_cast<whisper_context *>(engine));
}

}  // extern "C"
