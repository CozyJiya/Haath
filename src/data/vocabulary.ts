export type Kind = 'letter' | 'number' | 'word'

export interface SignDef {
  /** Stable id, also the label the classifier predicts. */
  id: string
  /** What appears in the English subtitle. */
  en: string
  /** Hindi subtitle text. */
  hi: string
  kind: Kind
  category: CategoryId
}

export type CategoryId = 'greetings' | 'alphabet' | 'numbers' | 'family' | 'food' | 'emergency'

export const CATEGORIES: { id: CategoryId; name: string; hi: string }[] = [
  { id: 'greetings', name: 'Greetings', hi: 'अभिवादन' },
  { id: 'alphabet', name: 'Alphabet', hi: 'वर्णमाला' },
  { id: 'numbers', name: 'Numbers', hi: 'संख्याएँ' },
  { id: 'family', name: 'Family', hi: 'परिवार' },
  { id: 'food', name: 'Food', hi: 'खाना' },
  { id: 'emergency', name: 'Emergency', hi: 'आपातकाल' },
]

const words = (category: CategoryId, list: [string, string][]): SignDef[] =>
  list.map(([en, hi]) => ({
    id: en.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''),
    en,
    hi,
    kind: 'word',
    category,
  }))

const LETTERS: SignDef[] = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => ({
  id: `letter-${l.toLowerCase()}`,
  en: l,
  hi: l,
  kind: 'letter',
  category: 'alphabet',
}))

const HINDI_DIGITS = '०१२३४५६७८९'
const NUMBERS: SignDef[] = Array.from({ length: 10 }, (_, n) => ({
  id: `number-${n}`,
  en: String(n),
  hi: HINDI_DIGITS[n],
  kind: 'number',
  category: 'numbers',
}))

export const VOCABULARY: SignDef[] = [
  ...words('greetings', [
    ['Namaste', 'नमस्ते'],
    ['Hello', 'हैलो'],
    ['Thank you', 'धन्यवाद'],
    ['Sorry', 'माफ़ कीजिए'],
    ['Please', 'कृपया'],
    ['Good morning', 'सुप्रभात'],
    ['Good afternoon', 'शुभ दोपहर'],
    ['Good evening', 'शुभ संध्या'],
    ['Good night', 'शुभ रात्रि'],
    ['Pleased', 'ख़ुशी हुई'],
    ['How are you?', 'आप कैसे हैं?'],
    ['Alright', 'ठीक है'],
    ['Goodbye', 'अलविदा'],
    ['Yes', 'हाँ'],
    ['No', 'नहीं'],
  ]),
  ...LETTERS,
  ...NUMBERS,
  ...words('family', [
    ['Mother', 'माँ'],
    ['Father', 'पिता'],
    ['Sister', 'बहन'],
    ['Brother', 'भाई'],
    ['Friend', 'दोस्त'],
    ['Family', 'परिवार'],
  ]),
  ...words('food', [
    ['Water', 'पानी'],
    ['Food', 'खाना'],
    ['Tea', 'चाय'],
    ['Milk', 'दूध'],
    ['Hungry', 'भूखा'],
  ]),
  ...words('emergency', [
    ['Help', 'मदद'],
    ['Doctor', 'डॉक्टर'],
    ['Pain', 'दर्द'],
    ['Hospital', 'अस्पताल'],
    ['Police', 'पुलिस'],
    ['Stop', 'रुको'],
  ]),
]

const BY_ID = new Map(VOCABULARY.map((s) => [s.id, s]))
export const getSign = (id: string) => BY_ID.get(id)
