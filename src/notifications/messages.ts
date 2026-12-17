import type { NudgeTone } from '../storage/storage';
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

export const HABIT_MESSAGES_EN: Record<HabitCategory, readonly string[]> = {
  Water: [
    'Drink some water.',
    'Time to hydrate. Coffee does not count.',
    'Your bottle is waiting. Take a few sips.',
    'Water now, excuses later.',
  ],
  'Break from screen': [
    'Put the phone down for a few minutes.',
    'Rest your eyes. Look away from the screen.',
    'Step away from the feed and stretch.',
  ],
  Gym: [
    'Time to train. Your future self is watching.',
    'Gym time. Show up and punch the card.',
    'Less scrolling, more lifting.',
  ],
  Study: [
    'Study time. One focused session, then you are free.',
    'Open your notes. Just one topic to start.',
    'Your syllabus misses you.',
  ],
  'No social media': [
    'Close the feed. Guard your focus.',
    'The timeline never ends. You have to.',
    'Stay off social media and protect today’s streak.',
  ],
  Code: [
    'Where is today’s commit?',
    'Open the editor. Ship one small piece.',
    'Code time. Bugs will not fix themselves.',
  ],
  Custom: [
    '{name}. Now is a good time.',
    'Time for {name}. Keep the streak alive.',
    'Do not leave {name} hanging today.',
  ],
};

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
export function messagesForCategory(
  category: string,
  tone: NudgeTone = 'hinglish'
): readonly string[] {
  const bank = tone === 'english' ? HABIT_MESSAGES_EN : HABIT_MESSAGES;
  if (Object.prototype.hasOwnProperty.call(bank, category)) {
    return bank[category as HabitCategory];
  }
  return bank.Custom;
}

/**
 * Pick a stable, non-repeating message for `habit` on `dateKey` at `slotIndex`.
 * Replaces `{name}` with the habit's name.
 */
export function messageFor(
  habit: Pick<Habit, 'id' | 'name' | 'category'>,
  dateKey: DateKey,
  slotIndex: number,
  tone: NudgeTone = 'hinglish'
): string {
  const list = messagesForCategory(habit.category, tone);
  const base = hashString(`${habit.id}:${dateKey}`);
  const safeSlot = Math.max(0, Math.floor(slotIndex));
  const template = list[(base + safeSlot) % list.length];
  return template.replace(/\{name\}/g, habit.name);
}

export interface TargetedNudgeInput {
  habit: Pick<Habit, 'id' | 'name' | 'category' | 'targetCount'>;
  dateKey: DateKey;
  slotIndex: number;
  hour: number;
  pendingCount: number;
  totalCount: number;
  streak: number;
  countToday: number;
  orderNumber: string;
  tone: NudgeTone;
  inactiveBackoff: boolean;
}

/**
 * Build a Punchout receipt-themed title + Duolingo-style escalated body
 * tailored to a specific pending habit, counter progress, and streak.
 */
export function targetedNudgeCopy(input: TargetedNudgeInput): { title: string; body: string } {
  const {
    habit,
    dateKey,
    slotIndex,
    hour,
    pendingCount,
    totalCount,
    streak,
    countToday,
    orderNumber,
    tone,
    inactiveBackoff,
  } = input;

  if (inactiveBackoff) {
    return {
      title: `ORDER #${orderNumber} • CHECK-IN`,
      body:
        tone === 'english'
          ? `Ready for a fresh start? Punch '${habit.name}' when you are.`
          : `Nayi shuruaat karein? Jab ready ho tab '${habit.name}' tick kar lena.`,
    };
  }

  if (habit.targetCount && habit.targetCount > 1 && countToday < habit.targetCount) {
    const remaining = habit.targetCount - countToday;
    return {
      title: `COUNTER // ${habit.name.toUpperCase()} (${countToday}/${habit.targetCount})`,
      body:
        tone === 'english'
          ? `${habit.name}: ${countToday}/${habit.targetCount} done. ${remaining} more to go today.`
          : `${habit.name}: ${countToday}/${habit.targetCount} done. ${remaining} aur baaki hai.`,
    };
  }

  if (hour >= 21 && streak >= 2) {
    return {
      title: `STREAK: ${streak}D • ${pendingCount} LEFT`,
      body:
        tone === 'english'
          ? `Your ${streak}-day streak is on the line. Punch '${habit.name}' before midnight.`
          : `${streak} din ki streak daav pe hai. '${habit.name}' tick kar, warna kal 0 se start.`,
    };
  }

  if (hour >= 18 && pendingCount === 1 && totalCount > 1) {
    return {
      title: `ORDER #${orderNumber} • 1 ITEM LEFT`,
      body:
        tone === 'english'
          ? `Only '${habit.name}' left — punch it to print today's receipt.`
          : `Bas '${habit.name}' bacha hai — tick kar aur aaj ka bill print ho jayega.`,
    };
  }

  return {
    title: `ORDER #${orderNumber} • ${habit.category.toUpperCase()}`,
    body: messageFor(habit, dateKey, slotIndex, tone),
  };
}
