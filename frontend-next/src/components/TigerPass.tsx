import { useId } from 'react';

// Based on Nanyue King Museum, object 49. Keep the metal edge separate from the inlay.
const bronze = {
  body: ['#69736b', '#394743', '#53645d', '#35423e', '#262f2c'],
  rim: ['#ead9af', '#a49d83', '#656859', '#8c856d'],
  inlay: ['#bd893f', '#f9d990', '#e3ae57', '#ffe6a3', '#cb974d'],
  mark: '#edd18d', cut: '#101d1b', glint: '#aec0a3',
};
const jadeGold = {
  ...bronze,
  body: ['#6b8274', '#324e44', '#4e7060', '#2c493f', '#20362e'],
};
const blackGold = {
  body: ['#66615d', '#312d2b', '#494545', '#2d2927', '#272320'],
  rim: ['#f9d288', '#a38757', '#856b40', '#7b6a4f'],
  inlay: ['#b79151', '#f8ce7f', '#f7c367', '#fad89c', '#cba158'],
  mark: '#f7c367', cut: '#1d1612', glint: '#ada99c',
};

export function TigerPass({ role }: { role: string }) {
  const finish = role === 'admin' ? jadeGold : role === 'moderator' ? blackGold : bronze;
  const classic = finish !== blackGold;
  const id = useId();
  const leaf = '#' + id + '-leaf';
  return <svg className="perm-role-face" aria-hidden="true" viewBox="0 0 380 232">
    <defs>
      <linearGradient id={id + '-bronze'} x1="0" y1="0" x2=".32" y2="1">
        <stop stopColor={finish.body[0]}/>
        <stop offset={classic ? .26 : .28} stopColor={finish.body[1]}/>
        <stop offset={classic ? .5 : .51} stopColor={finish.body[2]}/>
        <stop offset={classic ? .8 : .83} stopColor={finish.body[3]}/>
        <stop offset="1" stopColor={finish.body[4]}/>
      </linearGradient>
      <linearGradient id={id + '-rim'} x2=".25" y2="1">
        <stop stopColor={finish.rim[0]}/>
        <stop offset=".42" stopColor={finish.rim[1]}/>
        <stop offset=".74" stopColor={finish.rim[2]}/>
        <stop offset="1" stopColor={finish.rim[3]}/>
      </linearGradient>
      <linearGradient id={id + '-foil'} x2=".72" y2=".84">
        <stop stopColor={finish.inlay[0]}/>
        <stop offset=".2" stopColor={finish.inlay[1]}/>
        <stop offset=".46" stopColor={finish.inlay[2]}/>
        <stop offset={classic ? .68 : .69} stopColor={finish.inlay[3]}/>
        <stop offset="1" stopColor={finish.inlay[4]}/>
      </linearGradient>
      <path id={id + '-cast'} fillRule="evenodd" d="M52 2Q64 4 73 1Q81 0 93 5C108 11 137 7 130 33Q129 37 133 44C143 65 135 94 145 96Q150 99 154 91C185 35 229 19 284 54C275 19 293 1 318 1C352 0 370 31 341 76Q349 81 356 74C365 82 359 92 347 96C374 137 403 203 343 210Q329 211 317 203L288 210Q285 222 272 222L232 224C218 225 216 231 207 231H182C169 231 170 211 182 210L199 209L239 192Q220 175 209 154Q185 187 157 204C138 228 91 203 56 215Q45 220 13 218C-4 217 -2 195 16 194L31 193L54 181C28 121 63 118 72 88C76 76 60 72 41 78Q30 81 32 59L36 34Q29 26 39 6Q42 0 52 2Z
        M44 46C40 42 44 38 49 40Q60 37 59 45Q53 51 44 46Z
        M322 67C299 48 292 17 319 17C341 17 350 39 322 67Z
        M335 121C346 132 360 161 358 175Q355 190 335 181Z"/>
      <path id={id + '-leaf'} fillRule="evenodd" d="M0 0C16 -9 20 9 40 0C22 20 14 0 0 0ZM7 -.6C17 -.3 20 11 34 3C21 8 18 -3 7 -.6Z"/>
    </defs>
    <use href={'#' + id + '-cast'} fill={'url(#' + id + '-bronze)'} stroke={'url(#' + id + '-rim)'} strokeWidth={classic ? 2.4 : 2.65} strokeLinejoin="round"/>
    <g fill="none" stroke={finish.cut} strokeWidth="3.6" strokeOpacity={classic ? .72 : .88}>
      <path d="M35 27Q58 29 63 45M63 75Q98 102 127 38L115 35Q129 39 131 30M55 181Q96 173 107 188M150 210Q174 186 153 179Q145 173 155 167M209 154C201 114 241 91 280 119M289 209C258 188 266 142 246 158M284 54Q323 86 335 121M322 67L340 94M317 203L335 181"/>
    </g>
    <path d="M78 114Q104 91 148 99M212 131Q235 93 278 117M56 180Q98 173 106 186M286 56Q318 81 335 119" fill="none" stroke={finish.glint} opacity=".42" strokeWidth="2.5"/>
    <g fill={'url(#' + id + '-foil)'}>
      <use href={leaf} transform="translate(47 2) rotate(38) scale(.45 .6)"/>
      <use href={leaf} transform="translate(83 3) rotate(50) scale(.6 .65)"/>
      <use href={leaf} transform="translate(69 30) rotate(24) scale(1.15 1.24)"/>
      <use href={leaf} transform="translate(55 63) rotate(7) scale(1.1 1.3)"/>
      <use href={leaf} transform="translate(35 63) rotate(21) scale(.6 .7)"/>
      <use href={leaf} transform="translate(124 54) rotate(118) scale(1.3 1.35)"/>
      <use href={leaf} transform="translate(81 87) rotate(129) scale(1.25 1)"/>
      <use href={leaf} transform="translate(79 131) rotate(111) scale(1.13 1.1)"/>
      <use href={leaf} transform="translate(34 193) rotate(15) scale(1 .96)"/>
      <use href={leaf} transform="translate(73 184) rotate(35) scale(1.28 1.1)"/>
      <use href={leaf} transform="translate(102 165) rotate(29) scale(1.7 1.38)"/>
      <use href={leaf} transform="translate(145 148) rotate(14) scale(1.48 1.4)"/>
      <use href={leaf} transform="translate(167 130) rotate(15) scale(.98 .88)"/>
      <use href={leaf} transform="translate(163 77) scale(1.3 1.2)"/>
      <use href={leaf} transform="translate(192 50) rotate(23) scale(1.32 1.25)"/>
      <use href={leaf} transform="translate(231 40) rotate(20) scale(1.19 1.2)"/>
      <use href={leaf} transform="translate(285 96) rotate(46) scale(1.41 1.18)"/>
      <use href={leaf} transform="translate(220 117) rotate(42) scale(1.28 1.31)"/>
      <use href={leaf} transform="translate(258 114) rotate(71) scale(1.36 1.25)"/>
      <use href={leaf} transform="translate(290 139) rotate(68) scale(1.4 1.14)"/>
      <use href={leaf} transform="translate(268 187) rotate(203) scale(1.15 1.13)"/>
      <use href={leaf} transform="translate(218 199) rotate(18) scale(1.15 1.1)"/>
      <use href={leaf} transform="translate(299 6) rotate(14) scale(.72 .76)"/>
      <use href={leaf} transform="translate(352 22) rotate(121) scale(.74 .76)"/>
      <use href={leaf} transform="translate(313 74) rotate(254) scale(.72 .81)"/>
      <use href={leaf} transform="translate(336 78) rotate(18) scale(.51 .69)"/>
      <use href={leaf} transform="translate(344 93) rotate(82) scale(.86 .88)"/>
      <use href={leaf} transform="translate(369 132) rotate(106) scale(.84 .84)"/>
      <use href={leaf} transform="translate(332 188) rotate(0) scale(1 .98)"/>
    </g>
    <g fill="none" stroke={finish.mark} strokeLinecap="round" strokeWidth="2.7">
      <circle cx="76" cy="11" r="4.8" fill="#1d2927"/>
      <path d="M107 13Q119 20 115 23Q105 24 106 29"/>
      <path strokeWidth={classic ? 2.1 : 2.45} d="M91 125L100 144M96 123L104 142M95 134L115 124M111 115L120 135
        M149 105L164 112M152 103L153 94M160 108L156 97Q154 90 164 92Q166 84 175 84M162 98Q183 87 171 102L166 104L162 98M178 81L182 89M182 79L186 87
        M203 86L230 74M207 77L214 92M216 89L210 75Q220 72 224 84L216 89M217 73L226 88
        M255 66L264 79M259 64L267 76M267 63L275 74M274 59L282 71M262 69L278 63M259 85L289 73M269 82L272 88M276 79L280 85M283 77L286 82"/>
    </g>
  </svg>;
}
