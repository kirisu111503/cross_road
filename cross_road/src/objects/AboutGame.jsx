import { useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { Icon } from './Controls'
import { powers } from '../powers'
import { statsFor } from '../upgrades'
import { hauntedHill, seasonalMap } from '../holidays'
import './AboutGame.css'

const team = [
  ['Christian Isiderio', 'Game director & developer', 'me', 'christ111503'],
  ['Lance Desoloc', 'Developer', 'desoloc', 'maikeru.raansu'],
  ['Samantha Bulac', 'Artist', 'bulac', 'samantha.bulac'],
]

export default function AboutGame() {
  const [credits, setCredits] = useState(false)
  const [unlimited, setUnlimited] = useState(false)
  const classicStats = useOutletContext()
  const seasonal = seasonalMap()
  const { health, heal, lifeChance, dashRefill, cooldown, slowPercent, duration } = unlimited ? statsFor() : classicStats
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
            <div className="guide-modes" role="group" aria-label="Game mode">
              <button className="pixel" aria-pressed={!unlimited} onClick={() => setUnlimited(false)}>Classic</button>
              <button className="pixel" aria-pressed={unlimited} onClick={() => setUnlimited(true)}>Unlimited Road</button>
            </div>
            {seasonal && (
              <p>
                {seasonal} appears twice as often as each other map in {seasonal === hauntedHill ? 'October and November' : 'December'}.
                {seasonal !== hauntedHill && ' Turn on Weather effects to see the snow fall.'}
              </p>
            )}
            {unlimited ? (
              <p>
                Your score is the farthest row you reach. Every eight roads, you enter a new setting
                without stopping. Traffic stays at half of Classic’s top pace. You play with base skills
                and respawn just before the road where you got hit.
              </p>
            ) : (
              <p>
                Cross eight roads to win a round. Traffic gets faster each round as you travel through
                the city, countryside and forest. A hit sends you back to the start of the round.
              </p>
            )}
            <dl>
              <dt>WASD / Arrows</dt>
              <dd>Hold to move freely. Combine directions to steer diagonally. Drag to check traffic.</dd>
              <dt>Space</dt>
              <dd>
                Tap to jump two lanes. Hold Space or Jump to fly forward for up to {duration.flight} seconds.
                Steer sideways and release to land. Unused flight time carries over.
              </dd>
              <dt>
                Q <Icon name="dash" />
              </dt>
              <dd>
                Dash forward three lanes. You start with five charges. Wait {cooldown} seconds between dashes.
              </dd>
              <dt>Esc / P</dt>
              <dd>Pause or resume.</dd>
            </dl>
            <p>
              On touchscreens, open Settings → Controls to choose arrows or a joystick. Fixed keeps the
              joystick in place. Floating puts it under your finger until you lift it. Drag a second
              finger to look around while steering. Use Edit layout to move buttons and adjust each
              control’s size and opacity. You start with {health} hearts.
              After a hit, you respawn with three seconds of immunity.
            </p>
            <h2>Power bubbles</h2>
            <p>Wait for a gap in traffic, then steer through a bubble to collect it.</p>
            <ul className="power-guide">
              {Object.entries({
                life: `Restore ${heal} ${heal === 1 ? 'heart' : 'hearts'}, up to ${health}. Life has a ${lifeChance}% chance to appear every eight roads.`,
                armor: `Armor blocks one hit within ${duration.armor} seconds. When it breaks, every lane on that street clears for ${duration.blocked} seconds.`,
                immunity: `Pass through cars for ${duration.immunity} seconds.`,
                dash: `Restore ${dashRefill} ${dashRefill === 1 ? 'dash' : 'dashes'}, up to five. A hit won’t refill your charges.`,
                flight: `Fly Boost refills your flight time to ${duration.flight} seconds. Only this bubble restores it.`,
                slow: `Slow traffic by ${slowPercent}% for ${duration.slow} seconds.`,
                stop: `Stop Sign keeps new vehicles off all roads for ${duration.stop} seconds. Watch out for cars still passing through.`,
              }).map(([type, description]) => (
                <li key={type}>
                  <span style={{ color: powers[type].color }}>
                    <Icon name={powers[type].icon} />
                  </span>
                  {description}
                </li>
              ))}
            </ul>
            <h2>Coins, upgrades and skins</h2>
            <p>
              Collect one gold coin per street in either mode. Open Upgrades on the main menu to raise
              your Classic starting health to 10 hearts and each power to level 10.
            </p>
            <p>
              Choose Redeem code on the main menu to claim a reward once per browser save.
              Find unlocked skins in Shop under Owned.
            </p>
            <p>
              Open Shop to buy a slime skin, then choose Equip to wear it. Switch between owned
              skins for free. In Effects, tap a slime to preview its animation when you lose a heart.
              Skins marked with a star also leave trails and burst on jumps and dashes.
              Alice’s railgun dash destroys vehicles in her path. Your coins, upgrades, collection
              and equipped skin stay in this browser between runs, even offline.
            </p>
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
