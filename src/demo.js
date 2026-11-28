export function demoPhrases(state) {
  const date = state.entries.find((row) => row.id === 'example-2')?.date
  return [
    ['asMadam', 'मैं मैडम हूँ', 'Main Madam hoon'],
    ['setup', 'सुनीता दीदी, चार हज़ार महीना, दो छुट्टी', 'Sunita didi, chaar hazaar mahina, do chhutti'],
    ['yes', 'हाँ', 'Haan'], ['asDidi', 'मैं दीदी हूँ', 'Main Didi hoon'],
    ['present', 'आज मैंने काम किया', 'Aaj maine kaam kiya'],
    ['absence', 'आज नहीं आई', 'Aaj nahi aayi'], ['extra', 'आज एक्स्ट्रा बर्तन थे', 'Aaj extra bartan the'],
    ['advance', 'पाँच सौ पेशगी दी', 'Paanch sau advance diya'],
    ['advance', 'दो हज़ार पेशगी दी', 'Do hazaar advance diya'],
    ['month', 'इस महीने का हिसाब', 'Is mahine ka hisaab'],
    ['yes', 'ठीक है', 'Theek hai'], ['disputeBtn', 'नहीं, ये गलत है', 'Nahi, ye galat hai'],
    ...(date ? [['demoDate', date, date]] : []),
    ['noisyDemo', 'आज…', 'Aaj…', 0.4], ['weakDemo', 'आज एक्स्ट्रा बर्तन थे', 'Aaj extra bartan the', 0.65],
  ]
}