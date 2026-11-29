// whisper.cpp can load an outside library named in environment variables to use Apple's neural
// processor ("ANEForge"). Dayplait never loads outside code, so that part is left out and replaced
// by these functions, which always say it is unavailable.
#include "aneforge/whisper-aneforge.h"

struct whisper_aneforge_context * whisper_aneforge_init(const char *) { return nullptr; }

void whisper_aneforge_encode(struct whisper_aneforge_context *, int64_t, int64_t, const float *, float *) {}

void whisper_aneforge_free(struct whisper_aneforge_context *) {}
