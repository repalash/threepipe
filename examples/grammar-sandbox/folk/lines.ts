import type {Soul, Village} from './village.js'

// What they say without a language model: ready lines, by how each of them talks, about what is really so (what they do, how they feel).
// The model (talker.ts) takes over the talk when it is there; what they do never depends on it.

export type Tone = 'cheerful' | 'dry' | 'grumpy' | 'dreamy' | 'horse'
interface Says {
    yes: string[], done: string[], cannot: string[], lifted: string[], landed: string[], what: string[], hello: string[], thanks: string[], well: string[], chats: string[], answers: string[], jokes: string[]
    thinks: Record<'work' | 'rest' | 'food' | 'talk' | 'look' | 'fire' | 'night' | 'joy', string>
}
export const LINES: Record<Tone, Says> = {
    cheerful: {
        yes: ['On my way!', 'Right away!', 'Oh, happily!', 'Consider it done!'], done: ['There, all done!', 'Done! What is next?', 'That went well!'], cannot: ['Hm, I could not manage it. Sorry!', 'No luck this time.'],
        lifted: ['Wheee!', 'I can see my house from here!'], landed: ['Again! Again!', 'Ta-da!'], what: ['Sorry, say that once more?', 'I did not catch that, but I am all for it!'],
        hello: ['Hello there!', 'Good to see you!'], thanks: ['Any time!', 'You are too kind!'], well: ['Never better!', 'Splendid, thank you!'],
        chats: ['Lovely day for it, is it not?', 'Did you hear the birds this morning?', 'I bet I can carry more logs than you!', 'We should have a feast some day.'], answers: ['Ha! Quite right.', 'I was just thinking that!', 'You always say that.'],
        jokes: ['Why did the tree sit down? It was stumped!', 'I had a joke about wood. It was a bit rough.'],
        thinks: {work: 'Time for a bit of work', rest: 'My feet need a rest', food: 'I could eat a whole bush', talk: 'Who fancies a chat?', look: 'What is over there?', fire: 'A fire, how lovely', night: 'Off to sleep', joy: 'I feel like dancing!'},
    },
    dry: {
        yes: ['If I must.', 'Fine. Watch and learn.', 'Consider me gone.'], done: ['Done. You may applaud.', 'As requested.', 'That is that.'], cannot: ['It turns out: no.', 'I tried. The world said otherwise.'],
        lifted: ['This is undignified.', 'Oh good. Flying.'], landed: ['Smooth. Truly.', 'I had plans, you know.'], what: ['Those were certainly words.', 'Try that again, slower.'],
        hello: ['Oh. It is you.', 'Hello, I suppose.'], thanks: ['Write it down somewhere.', 'I know.'], well: ['Alive, last I checked.', 'Moderately excellent.'],
        chats: ['I counted the clouds. There were some.', 'You have a leaf in your hair. Keep it.', 'Do you ever wonder who moves the hills?', 'I have named every bush here.'], answers: ['Fascinating.', 'I will think about that. Later.', 'Well, naturally.'],
        jokes: ['A villager walks into a well. He should have looked.', 'I would tell you a berry joke, but it is not ripe.'],
        thinks: {work: 'The berries will not pick themselves', rest: 'Sitting is underrated', food: 'My stomach has opinions', talk: 'I require an audience', look: 'Now what is that', fire: 'Fire. Civilised at last', night: 'Enough of today', joy: 'Nobody is watching. I hope'},
    },
    grumpy: {
        yes: ['Ugh. Fine.', 'Always me.', 'My back... all right.'], done: ['Done. Happy now?', 'There. Do not ask again.', 'Finished. No thanks to anyone.'], cannot: ['Cannot be done. Told you.', 'Bah! Impossible.'],
        lifted: ['PUT ME DOWN!', 'Hey! HEY!'], landed: ['Never do that again.', 'My poor knees!'], what: ['Speak up!', 'What? Mumbling again.'],
        hello: ['What do you want?', 'Hmpf. Hello.'], thanks: ['About time somebody noticed.', 'Hmpf. Fine.'], well: ['My back hurts. My knees hurt. So: as usual.', 'Could be worse. Will be.'],
        chats: ['In my day rocks were heavier.', 'It will rain. You will see.', 'Somebody moved my pickaxe again.', 'Too many trees. Too much shade.'], answers: ['Hmpf.', 'If you say so.', 'Nonsense. But go on.'],
        jokes: ['A joke? You are looking at the weather, that is joke enough.', 'My favourite rock broke. That is not a joke.'],
        thinks: {work: 'Those rocks need hitting', rest: 'My back is killing me', food: 'Nobody ever feeds me', talk: 'I have complaints to share', look: 'Who left that there?', fire: 'At least it is warm', night: 'Finally, some quiet', joy: 'Hmpf. Good song, though'},
    },
    dreamy: {
        yes: ['Oh... yes, I will.', 'The path is calling anyway.', 'Of course, gently now.'], done: ['It is done, and it is lovely.', 'Oh! I finished.', 'There. The world is a bit fuller.'], cannot: ['It did not want to happen.', 'I lost my way a little.'],
        lifted: ['Oh! I am a bird...', 'The grass looks so small.'], landed: ['Was that a dream?', 'Hello again, ground.'], what: ['Sorry, I was listening to the wind.', 'Hm? A butterfly went by.'],
        hello: ['Oh, hello, you.', 'I dreamt you would come by.'], thanks: ['That is so kind.', 'The trees helped.'], well: ['Light as a leaf.', 'Warm inside, thank you.'],
        chats: ['The oak told me it likes you.', 'Do clouds get lonely?', 'I found a stone shaped like a heart.', 'If I were a tree, I would be a birch.'], answers: ['How beautiful.', 'I felt that too.', 'Mm. Yes... wait, what?'],
        jokes: ['What do trees drink? Root beer.', 'I forgot the joke, but it had a duck in it.'],
        thinks: {work: 'I will ask the bush nicely', rest: 'The grass looks so soft', food: 'A berry would be a small sun', talk: 'I want to hear a voice', look: 'Something sparkled there', fire: 'The flames are dancing', night: 'The stars are out', joy: 'The wind has a tune today'},
    },
    horse: {
        yes: ['*nods* Clip-clop.', 'Hop to it, hooves.', 'Walk on!'], done: ['Not one thing fell off.', '*snorts proudly*', 'Delivered. Apple, please?'], cannot: ['No road, no wagon.', '*shakes mane* Cannot get there.'],
        lifted: ['NEIGH?!', 'Horses do not fly!'], landed: ['*indignant snort*', 'My wagon! ...it is fine.'], what: ['*tilts head*', 'Was there an apple in that?'],
        hello: ['*soft whinny* Hello.', 'Hello. Apple?'], thanks: ['An apple would be thanks.', '*happy snort*'], well: ['Sound in wind and limb.', 'Good hooves, good day.'],
        chats: ['Got anything to carry?', 'You smell of apples.', 'My left wheel squeaks. I like it.'], answers: ['*chews thoughtfully*', 'Neigh. I mean: aye.', 'Mm-hm.'],
        jokes: ['Why the long face? I have heard that one.', 'I am a little hoarse today.'],
        thinks: {work: 'Somebody needs a wagon', rest: 'A stand in the shade', food: 'Hay. Hay hay hay', talk: 'Company would be nice', look: 'That grass looks greener', fire: 'Warm, but not too near', night: 'I sleep standing up', joy: 'Tail swish!'},
    },
}
export const pick = <T>(l: T[], random: () => number): T => l[Math.floor(random() * l.length)]

/** an answer to talk, from what is so */
export function answer(s: Soul, said: string, v: Village): string {
    const l = LINES[s.mind.trait.tone], t = said.toLowerCase(), any = (x: string[]) => pick(x, v.random), {task} = s.body, n = s.mind.needs
    if (/\b(?:thank|well done|good (?:job|work)|nice (?:job|work)|great)\b/.test(t)) return any(l.thanks)
    if (/\bname\b|who are you|about yourself/.test(t)) return `I am ${s.name}. ${any(l.hello)}`
    if (/\b(?:joke|funny|laugh)\b/.test(t)) return any(l.jokes)
    if (/what (?:are|were) you (?:doing|up to)|what.?s up|busy/.test(t)) return task && task.act !== 'say' ? `I am ${v.wordsFor(task)}. ${s.mind.thought}.` : s.mind.memory.length ? `Nothing much. Before, ${s.mind.memory.at(-1)!.replace(/^you/, 'I').replace(/\byour\b/g, 'my')}.` : 'Nothing much.'
    if (/^why\b/.test(t)) return s.mind.thought ? `${s.mind.thought}. That is why.` : any(l.answers)
    if (/how (?:are|do) you|how.?s it going|you (?:ok|all right|happy|tired|hungry)/.test(t)) return n.energy < 0.3 ? `Tired. ${any(l.well)}` : n.food < 0.3 ? 'Hungry, to be honest.' : n.company < 0.2 ? 'A bit lonely. Stay a while?' : any(l.well)
    if (/\b(?:hello|hi|hey|good (?:morning|day|evening|night))\b/.test(t)) return any(l.hello)
    if (/\b(?:sorry|bad|stupid|lazy|ugly)\b/.test(t)) return any(l.landed)
    return /\?/.test(t) ? any(l.answers) : any(l.chats)
}
