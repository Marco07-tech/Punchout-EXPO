import type { DateKey, Habit, HabitCategory } from '../types';

export const HABIT_MESSAGES: Record<HabitCategory, readonly string[]> = {
  Water: [
    'Pani pelo',
    'Pani pi le, chai ko hydration nahi kehte.',
    'Bottle ko dekh. Woh tujhe kab se dekh rahi hai.',
    'Pani. Abhi. Baad me nahi.',
    'Dehydrated hero banne ka shauk hai kya? Pani pi.',
  ],
  'Break from screen': [
    'Phone rakh',
    'Aankhein bhi insaan hain. Thodi der door dekh.',
    'Phone ne tujhe pakda hua hai. Chhod de usse.',
    'Khidki ke bahar dekh. Wahan bhi duniya hai.',
  ],
  Gym: [
    'Gym jaa kamjor',
    'Gym ka time. Bahane kal bhi mil jayenge.',
    'Bed ne tujhe bahut rok liya. Utth, gym jaa.',
    'Aaj ka plan: sochna kam, gym zyada.',
  ],
  Study: [
    'Padhle beta, phone chalane se ghar nahi chalega',
    'Padhai ka time. Reels kal bhi wahin milengi.',
    'Ek topic. Sirf ek. Phir tu free.',
    'Syllabus ne tujhe miss kiya. Khol use.',
  ],
  'No social media': [
    'Phir khol liya Instagram? Band kar.',
    'Scroll karte karte time kha gaya. Band kar.',
    'Feed kabhi khatam nahi hoti. Tu hi band kar.',
    'Instagram ne bulaya hoga. Tu mat ja.',
  ],
  Code: [
    'Aaj ka commit kahan hai?',
    'Code likh. Bugs khud se nahi banenge.',
    'Ek chhota feature. Phir chhutti.',
    'Laptop khol. Abhi.',
  ],
  Custom: [
    '{name}. Abhi. Bahana baad me.',
    '{name} ka time ho gaya, hero.',
    '{name} khud nahi hoga. Tu kar.',
  ],
};

export const NUDGE_MESSAGES: readonly string[] = [
  'Punchout khula nahi kab se. Streak ro rahi hai.',
  'Aaj ka bill abhi bhi khali hai.',
  'Habit tick karne me 2 second lagte hain. Reels me 2 ghante. Hisaab laga.',
  'Streak ko akela mat chhod.',
  'Ek habit tick kar. Sirf ek. Baaki baad me.',
  'Tu bhoolega, main yaad dilaunga. Yehi meri naukri hai.',
  'Bill printer thak gaya intezaar karte karte.',
  'Aaj ka din ginti me aayega ya nahi? Tu decide kar.',
  'Kal ka tu aaj ke tu ko dekh raha hai. Sharminda mat kar.',
  'Phone haath me hai toh Punchout bhi khol le.',
  'Streak toot gayi toh shok sabha tere ghar pe.',
  'Rest day sirf do milte hain. Ginti yaad rakh.',
  'Sab habits done matlab receipt print. Tujhe receipt chahiye ya nahi?',
  'Punchout: tera sabse sasta personal trainer. Free hai, sun le.',
  'Kuch nahi karna? Phir bhi ek baar app khol le. Dekh toh le kitna baaki hai.',
  'Mujhe ignore karega toh main aur notifications bhejunga. Dhamki nahi, wada hai.',
  'Aaj ke baad me kar lunga ki list lambi ho rahi hai.',
  'Ek aur din, ek aur bill. Chal.',
  'Streak 1 din ki ho ya 100 din ki, kimat dono ki hai. Aaj ka tick kar.',
  'Bhai, notification dekh raha hai toh app bhi khol.',
];

/** Simple deterministic FNV-1a 32-bit string hash. */
export function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Return the message list for a habit category, falling back to Custom for unknown values. */
export function messagesForCategory(category: string): readonly string[] {
  if (Object.prototype.hasOwnProperty.call(HABIT_MESSAGES, category)) {
    return HABIT_MESSAGES[category as HabitCategory];
  }
  return HABIT_MESSAGES.Custom;
}

/**
 * Pick a stable, non-repeating message for `habit` on `dateKey` at `slotIndex`.
 * Replaces `{name}` with the habit's name.
 */
export function messageFor(
  habit: Pick<Habit, 'id' | 'name' | 'category'>,
  dateKey: DateKey,
  slotIndex: number
): string {
  const list = messagesForCategory(habit.category);
  const base = hashString(`${habit.id}:${dateKey}`);
  const safeSlot = Math.max(0, Math.floor(slotIndex));
  const template = list[(base + safeSlot) % list.length];
  return template.replace(/\{name\}/g, habit.name);
}
