import type { Saga } from '../model/types';

/**
 * A short story for the sample family, and an example of how one is written. The family is made up.
 * What it says about history is true, and the pages it links to say so.
 */
export const sampleSaga = (added: string): Saga => ({
  id: 'saga1869',
  title: 'The year they left',
  about: 'A painted trunk from Norway, a bass voice from Wales, and how they came to be one family.',
  note: 'The family is made up. The history around it is real, and every chapter says which is which.',
  added,
  parts: [
    {
      id: 'trunk', title: 'The painted trunk', of: 'The Haugens, Marian’s family', line: 3,
      road: [{ lat: 59.48, lon: 8.63, name: 'Seljord' }, { lat: 59.21, lon: 9.61 }, { lat: 46.81, lon: -71.21, name: 'Quebec' }, { lat: 43.3, lon: -91.79, name: 'Decorah' }],
      scenes: [
        {
          art: 'northfarm', when: '1868', where: 'Seljord, Norway', beats: [
            { text: 'The trunk had roses on the lid, and on the front were Gunhild’s initials and a year, *1868*. They didn’t leave until the next spring. She packed it for a year.' },
            { text: 'Everyone in the valley knew somebody who had gone. Only Ireland ever sent a larger share of its people to the United States than Norway did.' },
          ],
        },
        {
          art: 'sea', when: 'May 1869', where: 'The Atlantic', beats: [
            { text: 'In May she and Ole sailed from Skien for Quebec with their daughter Anne, who was two. That same week, in Utah, the last spike went into a railroad that crossed the whole country.' },
            { text: 'The voyage was long, and many were sick. Anne came through it well.' },
          ],
        },
        {
          art: 'prairie', when: 'August 1869', where: 'Decorah, Iowa', beats: [
            { text: 'After nine weeks they were in Iowa. Ole found work in the harvest at a dollar and a half a day. At night, when he was asleep, Gunhild got out her pen.' },
          ],
        },
        {
          art: 'page', when: 'August 15, 1869', where: 'Gunhild’s letter', beats: [
            { text: '*Jorden er flad og sort*, she told her parents. The soil is flat and black, and there are no stones to clear. She also told them how often she longed for the mountains.', scan: { doc: 'docgunhild', box: [0.08, 0.425, 0.86, 0.165] } },
          ],
        },
      ],
      records: [
        { text: 'Marian told the story of the trunk, with its roses and its year.', person: 'a57' },
        { text: 'The voyage, the wages and the soil are in Gunhild’s letter of August 15, 1869.', doc: 'docgunhild' },
      ],
      history: [
        { text: 'Ireland is the only country that sent a larger share of its people to the United States than Norway.', url: 'https://en.wikipedia.org/wiki/Norwegian_Americans' },
        { text: 'The last spike was driven at Promontory Summit, Utah, on May 10, 1869.', url: 'https://en.wikipedia.org/wiki/First_transcontinental_railroad' },
      ],
      imagined: ['That everyone in the valley knew somebody who had gone, and that she wrote at night.'],
    },
    {
      id: 'choir', title: 'The last voice before supper', of: 'The Pryces, Thomas’s family', line: 0,
      road: [{ lat: 52.45, lon: -3.54, name: 'Llanidloes' }, { lat: 53.41, lon: -2.99, name: 'Liverpool' }, { lat: 40.71, lon: -74.01, name: 'New York' }, { lat: 41.41, lon: -75.66, name: 'Scranton' }],
      scenes: [
        {
          art: 'harbor', mood: 'steam', when: '1869', where: 'Liverpool', beats: [
            { text: 'Evan Pryce left Wales the same year, with his wife, Mary. He came from a town that wove flannel, and he was going to dig coal.' },
          ],
        },
        {
          art: 'snowroad', when: 'the first winter', where: 'Scranton, Pennsylvania', beats: [
            { text: 'That September a fire at Avondale, twenty miles down the valley, had killed a hundred and ten people. Most of the men who worked there were Welsh. Evan went down anyway, and kept going down for thirty years.' },
            { text: 'When the shift let out, the men from the chapel choir came up the hill still in harmony. Evan sang bass. His was the last voice you heard before supper.' },
          ],
        },
      ],
      records: [
        { text: 'Evan’s obituary has his birth at Llanidloes, the crossing in 1869, the thirty years in the mines and the choir.', doc: 'docevan', person: 'a32' },
        { text: 'The singing is from a story Thomas told.', person: 'a4' },
      ],
      history: [
        { text: 'The fire at the Avondale Colliery on September 6, 1869 killed 110 people. Most of the men who worked there were Welsh.', url: 'https://en.wikipedia.org/wiki/Avondale_Mine_disaster' },
        { text: 'Llanidloes was a center of the flannel trade.', url: 'https://en.wikipedia.org/wiki/Llanidloes' },
      ],
      imagined: ['What Evan made of the fire at Avondale. He can’t have missed hearing of it.'],
    },
    {
      id: 'wedding', title: 'Everybody else', of: 'Both families',
      scenes: [
        {
          art: 'map', when: 'February 11, 1985', where: 'Boston',
          roads: [
            { line: 0, stops: [{ lat: 41.41, lon: -75.66, name: 'Scranton' }, { lat: 42.36, lon: -71.06, name: 'Boston' }] },
            { line: 3, stops: [{ lat: 43.3, lon: -91.79, name: 'Decorah' }, { lat: 42.63, lon: -71.32 }, { lat: 42.36, lon: -71.06 }] },
          ],
          beats: [{ text: 'David Pryce was Evan’s great-great-grandson, and an engineer. Claire Gauthier was Gunhild’s great-great-granddaughter, and a nurse. They were married in Boston in the middle of winter.' }],
        },
        {
          art: 'sky', beats: [
            { text: 'The trunk is still in the family. There is a scorch mark on the lid from the stove in the first house in Iowa.', show: 'north' },
            { text: 'Those are two roads out of a great many. Here is everybody else.', show: 'chart' },
          ],
        },
      ],
      records: [
        { text: 'David and Claire were married in Boston on February 11, 1985.', person: 'a2' },
        { text: 'The scorch mark is in the story of the trunk.', person: 'a7' },
      ],
    },
  ],
});
