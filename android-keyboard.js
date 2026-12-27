"use strict";

const androidKeyRows = [
  ["1234567890-=", "!@#$%^&*()_+", 2],
  ["qwertyuiop[]", "QWERTYUIOP{}", 16],
  ["asdfghjkl;'", "ASDFGHJKL:\"", 30],
  ["zxcvbnm,./", "ZXCVBNM<>?", 44]
];
const androidSpecialKeys = new Map([
  ["Escape",1], ["Backspace",14], ["Tab",15], ["Enter",28], [" ",57],
  ["Home",102], ["ArrowUp",103], ["ArrowLeft",105], ["ArrowRight",106],
  ["End",107], ["ArrowDown",108], ["Delete",111]
]);
const androidAsciiKeys = new Map([
  ["\u0060",{code:41,shift:false}], ["~",{code:41,shift:true}],
  ["\\",{code:43,shift:false}], ["|",{code:43,shift:true}]
]);

for (const [letters, shifted, start] of androidKeyRows) {
  for (let i = 0; i < letters.length; i++) {
    androidAsciiKeys.set(letters[i], { code: start + i, shift: false });
    androidAsciiKeys.set(shifted[i], { code: start + i, shift: true });
  }
}

const androidTextKeys = new Map([...androidAsciiKeys].map(([char, key]) => [`${key.code}:${key.shift}`, char]));

function androidTypingKey(key) {
  if (androidSpecialKeys.has(key)) return { code: androidSpecialKeys.get(key), shift: false };
  return androidAsciiKeys.get(key) || null;
}

if (typeof module === "object") module.exports = { androidTypingKey, androidTextKeys };
