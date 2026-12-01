#import <Foundation/Foundation.h>
#import <Speech/Speech.h>
#import <AVFoundation/AVFoundation.h>
#import "speech_bridge.h"

static SFSpeechRecognizer *g_recognizer = nil;
static SFSpeechAudioBufferRecognitionRequest *g_request = nil;
static SFSpeechRecognitionTask *g_task = nil;
static AVAudioEngine *g_engine = nil;
static SpeechTextCallback g_callback = NULL;
static BOOL g_running = NO;
static BOOL g_restarting = NO;

static void emit_error(const char *msg) {
  if (g_callback) g_callback(NULL, 0, msg);
}

static void emit_text(NSString *text, BOOL isFinal) {
  if (!g_callback || text.length == 0) return;
  g_callback([text UTF8String], isFinal ? 1 : 0, NULL);
}

static void stop_task_only(void) {
  if (g_task) {
    @try { [g_task cancel]; } @catch (__unused NSException *e) {}
    g_task = nil;
  }
  if (g_request) {
    @try { [g_request endAudio]; } @catch (__unused NSException *e) {}
    g_request = nil;
  }
}

static void teardown_all(void) {
  stop_task_only();
  if (g_engine) {
    @try {
      if (g_engine.isRunning) [g_engine stop];
      [g_engine.inputNode removeTapOnBus:0];
    } @catch (__unused NSException *e) {}
    g_engine = nil;
  }
}

void mathed_speech_stop(void) {
  g_running = NO;
  g_restarting = NO;
  teardown_all();
  g_recognizer = nil;
  g_callback = NULL;
}

int mathed_speech_available(void) {
  if (@available(macOS 10.15, *)) {
    SFSpeechRecognizer *probe = [[SFSpeechRecognizer alloc] initWithLocale:[NSLocale localeWithLocaleIdentifier:@"fr-FR"]];
    return probe != nil ? 1 : 0;
  }
  return 0;
}

static void begin_recognition(void) {
  if (!g_running || !g_recognizer || !g_engine) return;

  stop_task_only();

  g_request = [[SFSpeechAudioBufferRecognitionRequest alloc] init];
  g_request.shouldReportPartialResults = YES;
  if ([g_request respondsToSelector:@selector(setAddsPunctuation:)]) {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wunguarded-availability-new"
    g_request.addsPunctuation = YES;
#pragma clang diagnostic pop
  }

  __block NSString *lastPartial = @"";
  g_task = [g_recognizer recognitionTaskWithRequest:g_request
                                      resultHandler:^(SFSpeechRecognitionResult *result, NSError *error) {
    if (!g_running || g_restarting) return;
    if (error) {
      NSInteger code = error.code;
      // cancelled / no speech / retry — si on a du texte, le finaliser
      if (code == 1 || code == 216 || code == 1110 || code == 1101) {
        if (lastPartial.length > 0 && (code == 1 || code == 216)) {
          emit_text(lastPartial, YES);
          lastPartial = @"";
        }
        return;
      }
      emit_error([[error localizedDescription] UTF8String]);
      return;
    }
    if (!result) return;
    NSString *text = result.bestTranscription.formattedString;
    lastPartial = text ?: @"";
    emit_text(text, result.isFinal);
    if (result.isFinal) {
      lastPartial = @"";
      g_restarting = YES;
      dispatch_async(dispatch_get_main_queue(), ^{
        g_restarting = NO;
        if (g_running) begin_recognition();
      });
    }
  }];
}

static void start_engine(void) {
  if (!g_running || !g_recognizer) return;

  teardown_all();

  NSError *err = nil;
  g_engine = [[AVAudioEngine alloc] init];
  AVAudioInputNode *input = g_engine.inputNode;
  AVAudioFormat *format = [input outputFormatForBus:0];
  if (format.sampleRate == 0 || format.channelCount == 0) {
    emit_error("Aucun microphone détecté. Vérifie Réglages → Confidentialité → Microphone.");
    mathed_speech_stop();
    return;
  }

  [input installTapOnBus:0 bufferSize:1024 format:format block:^(AVAudioPCMBuffer *buffer, __unused AVAudioTime *when) {
    if (g_request) [g_request appendAudioPCMBuffer:buffer];
  }];

  [g_engine prepare];
  if (![g_engine startAndReturnError:&err]) {
    NSString *msg = err.localizedDescription ?: @"Impossible de démarrer le micro";
    emit_error([msg UTF8String]);
    mathed_speech_stop();
    return;
  }

  begin_recognition();
}

int mathed_speech_start(const char *locale, SpeechTextCallback callback) {
  if (@available(macOS 10.15, *)) {
    mathed_speech_stop();
    g_callback = callback;
    g_running = YES;

    NSString *loc = locale ? [NSString stringWithUTF8String:locale] : @"fr-FR";
    g_recognizer = [[SFSpeechRecognizer alloc] initWithLocale:[NSLocale localeWithLocaleIdentifier:loc]];
    if (!g_recognizer) {
      g_recognizer = [[SFSpeechRecognizer alloc] initWithLocale:[NSLocale currentLocale]];
    }
    if (!g_recognizer) {
      emit_error("Reconnaissance vocale indisponible.");
      g_running = NO;
      return -1;
    }
    g_recognizer.defaultTaskHint = SFSpeechRecognitionTaskHintDictation;

    [SFSpeechRecognizer requestAuthorization:^(SFSpeechRecognizerAuthorizationStatus status) {
      dispatch_async(dispatch_get_main_queue(), ^{
        if (!g_running) return;
        switch (status) {
          case SFSpeechRecognizerAuthorizationStatusAuthorized:
            start_engine();
            break;
          case SFSpeechRecognizerAuthorizationStatusDenied:
            emit_error("Reconnaissance vocale refusée. Réglages → Confidentialité et sécurité → Reconnaissance vocale → MathÉditeur.");
            g_running = NO;
            break;
          case SFSpeechRecognizerAuthorizationStatusRestricted:
            emit_error("Reconnaissance vocale restreinte sur cet appareil.");
            g_running = NO;
            break;
          default:
            emit_error("Autorise la reconnaissance vocale quand macOS le demande.");
            g_running = NO;
            break;
        }
      });
    }];
    return 0;
  }
  emit_error("macOS 10.15+ requis pour la dictée.");
  return -1;
}
