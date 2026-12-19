import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from './Controls'
import { powers } from '../powers'
import './AboutGame.css'

const team = [
  ['Christian Isiderio', 'Game director & developer', 'me', 'christ111503'],
  ['Lance Desoloc', 'Developer', 'desoloc', 'maikeru.raansu'],
  ['Samantha Bulac', 'Artist', 'bulac', 'samantha.bulac'],
]

export default function AboutGame() {
  const [credits, setCredits] = useState(false)
  return (
    <div className="guide">
      <section className="pixel manual">
        <h1>{credits ? 'Credits' : 'How to play'}</h1>
        {credits ? (
          <>
            <p>
              Lost in the city, Rimuru is trying to find a way back to the meadow. Every street brings a
              faster wave of traffic.
            </p>
            <ul className="team">
              {team.map(([name, role, image, profile]) => (
                <li key={name}>
                  <img src={'/' + image + '.jpg'} alt="" />
                  <div>
                    <a target="_blank" rel="noreferrer" href={'https://web.facebook.com/' + profile}>
                      {name}
                    </a>
                    <p>{role}</p>
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <p>
              Cross eight roads to reach the checkered line. Each level takes you to the city, countryside or
              forest. Rest on the sidewalks or grass between roads.
            </p>
            <dl>
              <dt>WASD / Arrows</dt>
              <dd>Hold to move freely. Combine directions to steer diagonally. Drag to check traffic.</dd>
              <dt>Space</dt>
              <dd>
                Tap to jump two lanes. Hold Space or Jump to fly forward for up to three seconds.
                Steer sideways and release to land. Unused flight time carries over.
              </dd>
              <dt>
                Q <Icon name="dash" />
              </dt>
              <dd>
                Dash forward three lanes. You start with five charges. Wait three seconds between dashes.
              </dd>
              <dt>Esc / P</dt>
              <dd>Pause or resume.</dd>
            </dl>
            <p>
              On touchscreens, use the arrows, Jump and the lightning button. You start with five hearts.
              After a hit, you respawn with three seconds of immunity.
            </p>
            <h2>Power bubbles</h2>
            <p>Wait for a gap in traffic, then steer through a bubble to collect it.</p>
            <ul className="power-guide">
              {Object.entries({
                life: 'Restore one heart, up to five.',
                armor: 'Block one car hit within ten seconds.',
                immunity: 'Pass through cars for three seconds.',
                dash: 'Restore one dash, up to five. Charges carry across levels.',
                flight: 'Fly Boost refills your flight time to three seconds. Only this bubble restores it.',
                slow: 'Slow traffic by 30% for five seconds.',
              }).map(([type, description]) => (
                <li key={type}>
                  <span style={{ color: powers[type].color }}>
                    <Icon name={powers[type].icon} />
                  </span>
                  {description}
                </li>
              ))}
            </ul>
          </>
        )}
        <Link className="pixel primary" to="/">
          Main menu
        </Link>
        <button className="credits" onClick={() => setCredits(!credits)}>
          {credits ? 'How to play' : 'Credits'}
        </button>
      </section>
    </div>
  )
}
