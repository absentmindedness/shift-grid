// Available sounds:
// fingerclick_1.wav
// fingerclick_slow.wav
// flick_plastic_case_1.wav
// flick_plastic_case_2.wav
// flick_plastic_case_slowed_2.wav
// flick_small_plastic_slowed_2.wav
// flick_small_plastic_slowed_3.wav
// hollow_plastic_hit_4.wav
// metal_drum_hollow_bong.wav
// open_cork_bottle_higher.wav
// open_cork_bottle_low.wav
// paper_flick_1.wav
// paper_ruffle.wav
// plastic_hit_3.wav
// plastic_hit_4.wav
// plastic_hit_felt_1.wav
// plastic_hit_felt_2.wav
// pliers_snap_3.wav
// pliers_snap_slowed_3.wav
// small_metal_discs_2.wav
// spoon_on_mug_slowed_1.wav
// stones_collide_3.wav
// two_small_stones_hit_1.wav
// wooden_game_pieces_3.wav
// wooden_game_pieces_round_2.wav
// wooden_game_pieces_round_slowed_3.wav
// wooden_game_pieces_slowed_3.wav

type SoundEntry = { file: string | null; volume: number; pitchShift:number; pitchJitter: number }

export const SOUND_CONFIG = {
  ominoPickup: { file: 'wooden_game_pieces_slowed_3.wav', volume: 0.7, pitchShift: 1, pitchJitter: 0.25 },
  ominoSnap: { file: 'flick_small_plastic_slowed_2.wav', volume: 0.15, pitchShift: 0.8, pitchJitter: 0.2 },
  ominoDrop: { file: 'wooden_game_pieces_round_slowed_3.wav', volume: 0.5, pitchShift: 1.7, pitchJitter: 0.15 },
  ominoReturn: { file: 'wooden_game_piece_hit_felted_box_3.wav', volume: 0.5, pitchShift: 1, pitchJitter: 0.15 },
  ominoLock: { file: 'paper_ruffle.wav', volume: 0.9, pitchShift: 1, pitchJitter: 0.03 },
  ominoUnlock: { file: 'paper_ruffle.wav', volume: 0.9, pitchShift: .85, pitchJitter: 0.03 },
  //wordScore: { file: 'spoon_on_mug_slowed_1.wav', volume: 0.8, pitchShift: 1, pitchJitter: 0.25 },
  wordScore: { file: 'CML_mini_win.wav', volume: 0.8, pitchShift: 1.1, pitchJitter: 0.15 },
  boardClear: { file: 'CML_tiny_win.wav', volume: 0.4, pitchShift: 1.2, pitchJitter: 0 },
  dailyWin: { file: 'CML_win.wav', volume: 0.5, pitchShift: 1, pitchJitter: 0.0 },
  boardReset: { file: null, volume: 0.6, pitchShift: 1, pitchJitter: 0 },
  arcadeStart: { file: null, volume: 0.8, pitchShift: 1, pitchJitter: 0 },
  timerFinalBoard: { file: 'timer_blip_lose_1.wav', volume: 0.75, pitchShift: 1, pitchJitter: 0 },
  timerTick: { file: 'timer_blip_1.wav', volume: 0.6, pitchShift: 1, pitchJitter: 0.01 },
  arcadeGameOver: { file: 'CML_lose.wav', volume: 0.9, pitchShift: .8, pitchJitter: 0 },
  uiClick: { file: 'fingerclick_1.wav', volume: 0.3, pitchShift: .5, pitchJitter: 0.08 },
} satisfies Record<string, SoundEntry>

export type SoundEvent = keyof typeof SOUND_CONFIG
