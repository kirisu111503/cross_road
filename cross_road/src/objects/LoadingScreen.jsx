import { useLayoutEffect, useRef } from 'react'
import PropTypes from 'prop-types'
import { drawSkyline, drawTaxi } from '../art/loading'
import { Icon } from './Controls'
import './LoadingScreen.css'

export default function LoadingScreen({ loaded, total, loadedBytes, totalBytes, failed, offline, children }) {
  const skyline = useRef(null)
  const taxi = useRef(null)
  useLayoutEffect(() => {
    drawSkyline(skyline.current.getContext('2d'))
    drawTaxi(taxi.current.getContext('2d'))
  }, [])
  const preparing = total > 0 && loaded === total
  const percent = totalBytes ? Math.min(100, Math.floor(100 * loadedBytes / totalBytes)) : 0
  const megabytes = (loadedBytes / 1e6).toFixed(2) + ' / ' + (totalBytes / 1e6).toFixed(2) + ' MB'
  let stage
  if (offline) stage = !total ? 'Starting download' : percent === 100 ? 'Finalizing' : 'Saving offline'
  else if (!total) stage = 'Starting game'
  else if (preparing) stage = 'Preparing scene'
  else stage = percent === 100 ? 'Decoding assets' : 'Loading assets'
  return (
    <section className="loading-screen" aria-label={offline ? 'Offline installation' : 'Game startup'}>
      <canvas className="skyline" width="664" height="164" ref={skyline} aria-hidden="true" />
      {children}
      <div className="loading-road" aria-hidden="true">
        <canvas width="50" height="25" ref={taxi} />
      </div>
      {failed ? (
        <div className="load-error">
          <p role="alert">
            {preparing
              ? 'Could not start the 3D scene. Check that WebGL is available.'
              : 'Some files could not load. Check your connection and retry.'}
          </p>
          <button className="pixel primary" onClick={() => window.location.reload()}>Retry</button>
        </div>
      ) : (
        <div className="load-progress">
          <div className="load-caption">
            <Icon name="download" />
            <span role="status">{stage}</span>
            {totalBytes > 0 && <b>{percent}%</b>}
          </div>
          <div
            className="load-track"
            role="progressbar"
            aria-label={offline ? 'Offline download progress' : 'Game assets loaded'}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={totalBytes ? percent : undefined}
            aria-valuetext={totalBytes ? `${percent}%, ${megabytes}, ${loaded} of ${total} files ready` : undefined}
          >
            <div style={{ width: totalBytes ? percent + '%' : undefined }} />
          </div>
          {totalBytes > 0 && (
            <div className="load-details">
              <span>{megabytes}</span>
              <span>{loaded}/{total} files</span>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

LoadingScreen.propTypes = {
  loaded: PropTypes.number.isRequired,
  total: PropTypes.number.isRequired,
  loadedBytes: PropTypes.number.isRequired,
  totalBytes: PropTypes.number.isRequired,
  failed: PropTypes.bool.isRequired,
  offline: PropTypes.bool,
  children: PropTypes.node.isRequired,
}
