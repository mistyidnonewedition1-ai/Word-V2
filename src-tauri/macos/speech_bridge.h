#pragma once

#ifdef __cplusplus
extern "C" {
#endif

/** text / error are UTF-8 C strings (nullable). is_final: 1 = final, 0 = interim. */
typedef void (*SpeechTextCallback)(const char *text, int is_final, const char *error);

/** Returns 0 on success (async auth may still fail via callback). */
int mathed_speech_start(const char *locale, SpeechTextCallback callback);

void mathed_speech_stop(void);

int mathed_speech_available(void);

#ifdef __cplusplus
}
#endif
