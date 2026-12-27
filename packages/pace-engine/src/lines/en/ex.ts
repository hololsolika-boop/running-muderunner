import type { Gear } from '../../types';
import type { VoiceLines } from '../types';

/**
 * 전 애인 모드 영어 대사. 한국어(../ex.ts)를 옮긴 게 아니라 같은 상황을 영어로 새로 쓴 것이다.
 * 순간마다 하는 일(비웃음 → 들추기 → 확인 사살, 기어별 이야기)은 한국어와 같다. 외모·몸무게·나이·지역은 안 건드린다.
 * 숫자는 음성으로 뽑기 좋게 영어 낱말로 적는다. 대사를 고치면 음성도 다시 뽑아야 한다 (scripts/voice/README.md).
 */
const HR = ['Your heart rate is too high. Slow down and walk.', 'If you feel dizzy or your chest hurts, stop right away.'];

const M_SHORT = ['Figures.', 'Here we go again.', 'See?', 'Yeah, thought so.', 'Are you crawling?', 'What did I say?'];
const M_SEVERE = ['Here we go again.', 'See?', 'Are you crawling?'];
const M_CLOSING = ['Oh, now?', "Look who's trying.", 'Well, well.'];
const M_SLOWOVER = ['Just lie down, then.', 'No middle with you.', 'Extremes again.'];
const M_FAST = ["Slow down. You burn hot and then you're gone. I've seen it.", "That pace, the whole way? You don't finish things. Ease up.", "You thought that looked cool? It didn't. Slow down."];
const M_FASTSHORT = ['Slow down.', "You're overdoing it.", "You're showing off. Ease up."];
const M_FASTSEVERE = ['Hey. Slow down.', "You can't hold that.", 'Ease up. Now.'];
const M_FASTCLOSING = ['So you can listen.', 'A little slower.', 'Yeah. About there.'];
const M_FASTOVER = ['And now too much.', "You don't know enough when you see it.", 'Always all or nothing.'];
const M_COOL = ["It's almost over. Walk it off. I'm not walking you home."];
const M_COUNTDOWN = ['About to change. Got your excuse ready?', "It's changing. I'll just watch."];
const M_START = [
  "You? Running? Okay. Let's see how many days this lasts.",
  'New shoes again? How many times are you wearing these before you quit?',
  'Go ahead. I had nothing to do today anyway. This should be fun.',
  "You told me the same thing, remember? This time it's different.",
  "You're great at starting. Just starting.",
];
const M_WARM = ['Warm up first. Big entrances were always your thing.'];

export const EXM_EN: VoiceLines = {
  slow_mild: M_SHORT, slow_medium: M_SHORT, slow_severe: M_SEVERE, slow_closing: M_CLOSING, slow_overshoot: M_SLOWOVER,
  fast_warn: M_FAST, fast_warn_easy: M_FAST, fast_warn_warmup: M_FAST, fast_mild: M_FASTSHORT, fast_medium: M_FASTSHORT,
  fast_severe: M_FASTSEVERE, fast_closing: M_FASTCLOSING, fast_overshoot: M_FASTOVER,
  chaos_cooldown: M_COOL, start_cooldown: M_COOL, start_jog: M_COOL, countdown: M_COUNTDOWN, start_work: M_COUNTDOWN,
  chaos_warmup: M_START, start_warmup: M_START, start_free: M_START, start_build: M_WARM, start_steady: M_WARM,
  hello_dawn: M_START, hello_morning: M_START, hello_day: M_START, hello_evening: M_START, hello_night: M_START, hello_late: M_START,
  hill_up: ['Uphill. This is where the real you shows up.', 'You can slow down. You were going to anyway.'],
  hill_top: ["You made it up. You're going to bring this up forever, aren't you?", 'One hill and you look that proud.'],
  hill_down: ['Downhill. The one thing you were always good at.', "It's just gravity. Don't take credit."],
  halfway: ['Halfway. You were always good for half of something.', "Half to go. If you're going to quit, now's the least embarrassing time."],
  adjusted: ["I'll lower the bar. I never expected much from you.", "Fine, I'll adjust for you. Like I always did."],
  finish_good: ['You actually finished? I guess everybody gets one.', "Don't text me about it. I'm not going to say congrats."],
  finish_mid: ['You kept half of it. Half of everything, that was you.'],
  finish_hard: ["I'll pretend I didn't see today. For my own sake."],
  gear_crawl: [
    "You're in bed looking at our pictures, aren't you? Scroll slowly.",
    'Fine, rest. I need a breather too. Not because of you.',
    'Hold on, phone. Hey, babe. No, nobody important.',
    "You can walk. I guess you're not even trying to get away.",
  ],
  gear_easy: [
    "Your friend texted me. Three hours, huh? All about me. Keep it slow enough to talk.",
    "Take it easy. You were never going to get far.",
    'That playlist you made me? My new girlfriend loves it.',
    "Catch your breath. I'm not done talking.",
  ],
  gear_cruise: [
    'Some account with zero followers watched my story. That was you. Stay steady. Act natural.',
    'Hear those footsteps? You should be nervous.',
    'You looked back. Still into me?',
    "I'll keep my distance. Just like when we were together.",
  ],
  gear_tempo: [
    'This is a screenshot of you trashing me. You meant to send it to your friend. You sent it to me. Fix it.',
    "You still have my charger. I'm coming to get it right now.",
    "You saw me. Don't pretend you didn't. Run.",
    "I haven't seen that look in a while. Faster.",
  ],
  gear_fast: [
    'You up? At two in the morning? Better delete that before I read it.',
    'Hey, can we talk for a second? Why are you running?',
    "Okay, now I'm really running. You were always good at leaving.",
    'That long text you sent me? How about I read it out loud right now?',
  ],
  gear_sprint: [
    'Whoa. Did you just like my picture from three years ago? Run.',
    'Right behind you.',
    "If I catch you, we're back together. Run.",
    "I'm going to yell your name. So the whole block can hear.",
  ],
  hr_high: HR,
  friend_p3: ["Somebody hit the button. Don't cry. Run."],
  friend_p4: ['Somebody wants you fast. Good luck with that.'],
  friend_p5: ['Serious pace. You always were good at acting serious.'],
  friend_p6: ['This one? Even you can do this one.'],
  friend_p7: ['Somebody went easy on you. That makes one person.'],
  friend_p12: ["Crawl. Finally, something you're trained for."],
};

const F_SHORT = ['Typical.', 'Again?', "That's it?", 'See, this is it.', 'Not surprised.', 'Still the same.'];
const F_SEVERE = ["That's it?", 'See, this is it.', 'Still the same.'];
const F_CLOSING = ['Now you care?', 'And?', 'I mean, a little.'];
const F_SLOWOVER = ['Why not just stop.', 'No in-between, huh.', 'One extreme to the other.'];
const F_FAST = ["All fire at the start. That was the part I hated most. Slow down.", "Don't rush it. Remember what happened last time you rushed?", "You're going to crash. You think I haven't watched you crash before?"];
const F_FASTSHORT = ['Slow down.', "It's obvious.", 'Stop showing off.'];
const F_FASTSEVERE = ['I said slow down.', "You're about to crash.", 'Ease up. Now.'];
const F_FASTCLOSING = ['Oh, now you listen.', 'Slower.', 'Mm-hm. About there.'];
const F_FASTOVER = ['Too much.', 'You never know when to stop.', 'All or nothing, as usual.'];
const F_COOL = ["You can walk now. When it's over, it's over."];
const F_COUNTDOWN = ["It's about to change. You won't keep up, but still.", "It's changing. Fix your face."];
const F_START = [
  'You? Working out? Oh. Oh, you were serious. Sorry.',
  "If you're doing this so somebody sees it, stop. Nobody's looking.",
  'Must be time for a new profile picture.',
  'Go ahead. I can tell you the exact day you quit.',
  'Running to forget me? It took me a day to forget you.',
];
const F_WARM = ['Warm up first. If you get hurt, who exactly is coming to get you?'];

export const EXF_EN: VoiceLines = {
  slow_mild: F_SHORT, slow_medium: F_SHORT, slow_severe: F_SEVERE, slow_closing: F_CLOSING, slow_overshoot: F_SLOWOVER,
  fast_warn: F_FAST, fast_warn_easy: F_FAST, fast_warn_warmup: F_FAST, fast_mild: F_FASTSHORT, fast_medium: F_FASTSHORT,
  fast_severe: F_FASTSEVERE, fast_closing: F_FASTCLOSING, fast_overshoot: F_FASTOVER,
  chaos_cooldown: F_COOL, start_cooldown: F_COOL, start_jog: F_COOL, countdown: F_COUNTDOWN, start_work: F_COUNTDOWN,
  chaos_warmup: F_START, start_warmup: F_START, start_free: F_START, start_build: F_WARM, start_steady: F_WARM,
  hello_dawn: F_START, hello_morning: F_START, hello_day: F_START, hello_evening: F_START, hello_night: F_START, hello_late: F_START,
  hill_up: ['Uphill. When things got hard, people were the first thing you dropped.', "Go slow. It's not like you have another option."],
  hill_top: ['You made it up. And?', "Don't wait for applause."],
  hill_down: ['Downhill. A direction you know well.', 'Going down. Nobody has to teach you that.'],
  halfway: ['Halfway. This is where you always found an excuse. Go on, pick one.', "Half to go. My money's on no."],
  adjusted: ["I'll lower the target. I only ever believed half of what you said.", "I'll lower it. I wasn't expecting anything."],
  finish_good: ['You did it. Why are you telling me?', "Congrats. That's one thing everybody else already does."],
  finish_mid: ['You kept half. Better than you did with your promises to me.'],
  finish_hard: ["I'll keep today a secret. I'm the one who's embarrassed."],
  gear_crawl: [
    "Lights off, looking at old pictures. I know. Take your time.",
    "Relax, I'm not chasing you. Walk, whatever.",
    "My shoelace came undone. This is your chance. And you can't even take that, can you?",
    "Hang on, phone. Hi, baby. I'm just working out.",
  ],
  gear_easy: [
    "I saw your friend's face. Three hours of me, right? Go slow enough to keep talking.",
    "Take it easy. I'll catch you either way.",
    "I'm scrolling through your Instagram while I run. There's not much there. I'll be done soon.",
    'Catch your breath. I have a lot to say.',
  ],
  gear_cruise: [
    'An account with zero followers watched my story in one minute. Hi. Act natural, keep moving.',
    'Hear footsteps? Not me. Not yet.',
    "Okay, now it's worth chasing you.",
    "Don't look back. If you look back, you lose.",
  ],
  gear_tempo: [
    "This is about me. Did you mean to send this to me? Go on. Explain.",
    'Can you see me? Then you should speed up.',
    "You know that hoodie? I'm here to get it back.",
    "My mom was asking about you. At least answer before you run off.",
  ],
  gear_fast: [
    "You up? At two a.m.? If you're going to delete it, hurry.",
    "I just started running. You might want to run too.",
    "Let's talk. Why are you running? Guilty about something?",
    "That text you left on read? I'll read it to you now. Loudly.",
  ],
  gear_sprint: [
    'You just liked my picture from three years ago. Accident, right? Run.',
    'Right behind you.',
    "If I catch you, we're getting back together. Run.",
    "I'm going to scream your name. On three. Three.",
  ],
  hr_high: HR,
  friend_p3: ["Oh wow. Somebody out there really doesn't like you."],
  friend_p4: ['Fast one. Go on, then.'],
  friend_p5: ['Dead serious. The one thing you could never be.'],
  friend_p6: ["Just be average. Can you do that?"],
  friend_p7: ['Somebody took pity on you.'],
  friend_p12: ['Crawl. It suits you.'],
};

type Staged = readonly [readonly string[], readonly string[], readonly string[]];

export const EX_STAGED_EN: Record<'exm' | 'exf', Record<'slow' | 'back' | 'split', Staged>> = {
  exm: {
    slow: [
      ['Already? I honestly thought you had a little more in you.', "Yep, there you are. I'm not even surprised.", "If it's hard, just quit. You're good at that.", "See, what did I tell you? Oh, right. You don't listen."],
      ["It's always right here. We fell apart around here too.", 'Slowing down without a word. Your texts did the same thing.', "Coming up with an excuse? Take your time. I've heard them all."],
      ["Letting go right before the end. That's your thing. That's how you lost me.", 'You wonder why nothing ever changes for you? That. Right there.', 'I almost forgot why we broke up. Thanks. It just came back to me.'],
    ],
    back: [
      ["Oh, you're back. How many minutes is it this time?", "You got it right once. Don't look so proud. I can see you."],
      ["So you can do it. You just didn't. Good to know.", 'You still only show up after somebody gets mad.'],
      ["Yeah, you're on it now. For now.", "You're doing well. That's weird. It's not like you, and I don't trust it."],
    ],
    split: [
      ['People walk farther than that for a snack.'],
      ['You were late for every single date. And today you show up?', "Running like this won't bring me back. You know that, right?"],
      ["Still going. Oh, right. Nobody's waiting for you anymore."],
    ],
  },
  exf: {
    slow: [
      ['Mm-hm. I knew it.', 'You always did talk a good game.', 'Next time, right? With you it was always next time.', "I'm not disappointed. You'd have to expect something first."],
      ['I know this feeling. This is where the excuses start.', 'You think this is hard? I dated you.', 'It was like this back then too. You got quiet, you slowed down, and then you were gone.'],
      ["You can see the end, so you let go. You always did that when something was about to work.", "If our friends ask how you're doing, I'll say exactly the same.", "That's the third time today I've been glad we broke up."],
    ],
    back: [
      ["You're good at shining once.", 'Waiting for a compliment? Keep waiting.'],
      ["So you could do it. You just wouldn't. That's worse.", "You think you look different right now? You don't."],
      ['You got there, late. You always got there late.', "Now you figure it out. Now that it's got nothing to do with me."],
    ],
    split: [
      ["That's how far it was to walk me home. You said it was too much."],
      ['Quick today. My texts took you two days.', 'Anyone watching would think you actually work out.'],
      ['Still going? You never could take a hint.'],
    ],
  },
};

/** gear_*의 첫 줄에 이어지는 이야기 */
export const EX_GEAR_EN: Record<'exm' | 'exf', Record<Gear, { slow: string; back: string }>> = {
  exm: {
    crawl: { slow: "Scroll that fast and you'll hit like by accident.", back: "Done looking? Delete them. You can't, can you? I know." },
    easy: { slow: "You can't talk about me if you're out of breath.", back: 'All done? I spend about three seconds a year on you.' },
    cruise: { slow: "Way too obvious. I'm tapping on the profile.", back: 'Think you got away with it? I knew. I let you.' },
    tempo: { slow: "It's about to say read.", back: 'You unsent it. You know how fast I screenshot, right?' },
    fast: { slow: "I'm about to open it.", back: "You deleted it. It still says you unsent a message." },
    sprint: { slow: "There's the notification. I'm picking up my phone.", back: 'You unliked it. Yeah, I already saw.' },
  },
  exf: {
    crawl: { slow: "Swiping faster won't make them go away.", back: "All done? I don't even remember what I named that folder." },
    easy: { slow: "Don't get worked up. You'll cry again.", back: 'Got it all out? I almost forgot your name.' },
    cruise: { slow: "You're about to get caught.", back: 'Nice and quiet. I posted it so you would see it.' },
    tempo: { slow: "I'm zooming in.", back: 'You unsent it. I already saved it.' },
    fast: { slow: "I've got my phone in my hand.", back: 'Deleted. I read the whole thing in the preview.' },
    sprint: { slow: "Too late. I'm taking a screenshot.", back: 'You unliked it. Notifications don\'t unsend, you know.' },
  },
};
