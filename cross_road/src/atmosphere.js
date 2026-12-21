import * as THREE from 'three'
import { skyState } from './weather'
import { lighting, tile } from './environments'
import { hauntedHill, snowVillage } from './holidays'
import { presets } from './preferences'

const { lerp } = THREE.MathUtils

function skyDome(clouds) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      clouds: { value: clouds },
      time: { value: 0 },
      sun: { value: new THREE.Vector3() },
      horizon: { value: new THREE.Color() },
      day: { value: 1 },
      dusk: { value: 0 },
      cover: { value: 0 },
    },
    vertexShader: `
      varying vec3 direction;
      void main(){
        direction=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        // Keep the sky at the far plane even at shorter view distances.
        gl_Position.z=gl_Position.w;
      }
    `,
    fragmentShader: `
      varying vec3 direction;
      uniform sampler2D clouds;
      uniform vec3 horizon,sun;
      uniform float day,dusk,cover,time;
      float hash(vec2 p) { return fract(sin(dot(p,vec2(49.21,97.35)))*43758.54); }
      void main(){
        vec3 d=normalize(direction);
        float altitude=smoothstep(-.06,.19,d.y);
        vec2 uv=vec2(atan(d.x,-d.z)*.46 + time*.004, .38+d.y*1.8);
        vec3 sky=texture2D(clouds,vec2(abs(fract(uv.x*.5)*2.-1.),clamp(uv.y,.01,.99))).rgb;
        vec3 night=vec3(.006,.012,.066)+sky*.017;
        vec2 cell=vec2(atan(d.x,-d.z),d.y)*105.;
        float star=hash(floor(cell));
        night+=smoothstep(.935,1.,star)*(1.-smoothstep(.025,.17,length(fract(cell)-.5)))*(.7+.25*sin(time*1.5+star*120.));
        vec3 color=mix(night,sky,day);
        color=mix(color,vec3(.74,.185,.145)+sky*.38,dusk*.82);
        float dist=length(d-sun);
        vec3 disk=mix(vec3(.73,.86,1.),vec3(1.,.88,.47),day);
        color+=disk*smoothstep(0.,.014,sun.y)*(1.-cover)*(.38*exp(-dist*11.)+1.-smoothstep(.034,.037,dist));
        color=mix(horizon,color,altitude*(1.-cover));
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }
    `,
  })
  const dome = new THREE.Mesh(new THREE.SphereGeometry(155, 40, 24), material)
  // Draw after opaque scenery so hidden sky pixels can skip the shader.
  dome.renderOrder = 5
  return dome
}

// A few lights drifting among the trees on clear evenings.
function fireflies({ time, day, cover }) {
  const positions = new Float32Array(presets.High.fireflies * 3)
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = (i % 2 ? -1 : 1) * (6 + Math.random() * 11)
    positions[i + 1] = 1.2 + Math.random() * 3
    positions[i + 2] = 4 - Math.random() * 180
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  return new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { time, day, cover, forest: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
      uniform float time,day,cover,forest;
      varying float glow;
      void main(){
        float phase=position.z+time;
        vec3 drift=vec3(sin(phase*.7),.45*cos(phase),cos(phase*.6));
        vec4 pos=modelViewMatrix*vec4(position+drift,1.);
        glow=forest*(1.-day)*(1.-smoothstep(.0,.82,cover))*smoothstep(-.8,.9,sin(phase*2.1));
        glow*=smoothstep(4.,10.,-pos.z)*(1.-smoothstep(24.,46.,-pos.z));
        gl_PointSize=clamp(320./max(1.,-pos.z),4.,34.);
        gl_Position=projectionMatrix*pos;
      }
    `,
      fragmentShader: `
      varying float glow;
      void main(){
        float r=length(gl_PointCoord-.5);
        float light=1.-smoothstep(.04,.11,r)+.35*(1.-smoothstep(.04,.5,r));
        gl_FragColor=vec4(.85,1.,.32,glow*light);
      }
    `,
    }),
  )
}

// The same drop positions drive the streaks and ground ripples. Wrap around
// the player in world space so the rain doesn't move with the camera.
function weatherField() {
  const uniforms = {
    time: { value: 0 }, center: { value: new THREE.Vector2() },
    strength: { value: 0 }, snowfall: { value: 0 },
  }
  const count = presets.High.drops
  const seeds = new Float32Array(count * 6)
  for (let i = 0; i < seeds.length; i += 6) {
    for (let j = 0; j < 3; j++) seeds[i + j] = seeds[i + j + 3] = Math.random()
  }
  const common = `
    uniform float time,strength;
    uniform vec2 center;
    varying float opacity;
    void main(){
      float fall=time*(1.28+position.x*.36)+position.y;
      float phase=fract(fall);
      vec2 span=vec2(48.,54.);
      vec2 ground=position.xz*span + vec2(floor(fall)*2.9,0.);
      ground=mod(ground-center+span*.5,span)-span*.5+center;
  `
  const lines = new THREE.BufferGeometry()
  lines.setAttribute('position', new THREE.BufferAttribute(seeds, 3))
  const drops = new THREE.LineSegments(
    lines,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader:
        common +
        `
      float tip=mod(float(gl_VertexID),2.);
      float y=(1.-phase)*15.+tip*(.42+.47*position.z);
      vec4 pos=modelViewMatrix*vec4(ground.x-.19*y,y,ground.y,1.);
      gl_Position=projectionMatrix*pos;
      opacity=strength*(.58-.46*tip)*smoothstep(2.,7.,-pos.z)*(1.-smoothstep(22.,38.,-pos.z));
    }`,
      fragmentShader: `
      varying float opacity;
      void main(){gl_FragColor=vec4(.73,.86,1.,opacity);}
    `,
    }),
  )
  const points = new THREE.BufferGeometry()
  points.setAttribute(
    'position',
    new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(seeds, 6), 3, 0),
  )
  const rings = new THREE.Points(
    points,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader:
        common +
        `
      ground.x-=2.9;
      vec4 pos=modelViewMatrix*vec4(ground.x,.074,ground.y,1.);
      gl_Position=projectionMatrix*pos;
      float age=min(phase*4.,1.);
      gl_PointSize=clamp(190.*age/max(1.,-pos.z),1.,18.);
      opacity=strength*.56*(1.-age)*(1.-smoothstep(18.,32.,-pos.z));
    }`,
      fragmentShader: `
      varying float opacity;
      void main(){
        float radius=length((gl_PointCoord-.5)*vec2(2.,4.));
        gl_FragColor=vec4(.78,.89,1.,opacity*(1.-smoothstep(.06,.27,abs(radius-.73))));
      }
    `,
    }),
  )
  // Reuse the seed buffer but give flakes a slower descent and a sideways drift.
  const flakesGeometry = new THREE.BufferGeometry()
  flakesGeometry.setAttribute('position', points.getAttribute('position'))
  const flakes = new THREE.Points(
    flakesGeometry,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        uniform float time,snowfall;
        uniform vec2 center;
        varying float opacity;
        void main(){
          vec2 span=vec2(40.,42.);
          float phase=fract(time*(.11+.09*position.z)+position.y);
          vec2 drift=vec2(time*.52+sin(time*1.42+position.z*40.),.4*cos(time+position.x*30.));
          vec2 ground=mod(position.xz*span+drift-center+span*.5,span)-span*.5+center;
          vec4 pos=modelViewMatrix*vec4(ground.x,(1.-phase)*15.,ground.y,1.);
          gl_Position=projectionMatrix*pos;
          gl_PointSize=clamp((26.+position.y*35.)/max(1.,-pos.z),1.,6.);
          opacity=snowfall*smoothstep(2.,6.,-pos.z)*(1.-smoothstep(17.,29.,-pos.z));
          opacity*=1.-smoothstep(.94,1.,phase);
        }
      `,
      fragmentShader: `
        varying float opacity;
        void main(){
          float flake=1.-smoothstep(.22,.5,length(gl_PointCoord-.5));
          gl_FragColor=vec4(.97,.99,1.,opacity*flake);
        }
      `,
    }),
  )
  flakes.frustumCulled = drops.frustumCulled = rings.frustumCulled = false
  const field = new THREE.Group()
  field.add(drops, rings, flakes)
  return { field, uniforms, drops, rings, flakes }
}

// Reuse one pool of light footprints for the visible traffic instead of
// adding a real-time light for every vehicle.
export function createHeadlights(scene, capacity) {
  const beams = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      uniforms: { brightness: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
      varying vec2 vUv;
      varying float fade;
      void main(){
        vUv=uv;
        vec4 pos=modelViewMatrix*instanceMatrix*vec4(position,1.);
        fade=1.-smoothstep(18.,46.,-pos.z);
        gl_Position=projectionMatrix*pos;
      }
    `,
      fragmentShader: `
      varying vec2 vUv;
      varying float fade;
      uniform float brightness;
      void main(){
        float x=vUv.x;
        float y=abs(vUv.y-.5);
        float pool=1.-smoothstep(.04,.16+.4*x,abs(y-.18));
        float light=pool*(1.-x)*(1.-x)*smoothstep(0.,.09,x);
        gl_FragColor=vec4(1.,.86,.53,light*brightness*fade);
      }
    `,
    }),
    capacity,
  )
  beams.frustumCulled = false
  beams.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  scene.add(beams)
  const m = new THREE.Matrix4()
  const scale = new THREE.Vector3()
  return {
    begin(brightness) {
      beams.count = 0
      beams.visible = brightness > 0.01
      beams.material.uniforms.brightness.value = brightness
      beams.instanceMatrix.needsUpdate = true
    },
    add(x, z, lane) {
      if (!beams.visible) return
      const dir = Math.sign(lane.speed)
      const front = (lane.model === 5 ? 1.1 : 0.81) * tile
      m.makeRotationX(-Math.PI / 2)
      m.scale(scale.set(dir * 5.2, dir * 3.2, 1))
      m.setPosition(x + dir * (front + 2.3), 0.069, z)
      beams.setMatrixAt(beams.count++, m)
    },
  }
}

export function createAtmosphere(scene, clouds, sun, ambient, shadow, road) {
  const dome = skyDome(clouds)
  const { field, uniforms, drops, rings, flakes } = weatherField()
  const insects = fireflies(dome.material.uniforms)
  scene.add(dome, field, insects)
  const roadSurface = road.getObjectByName('Box002_RoadBase_0').material
  const base = roadSurface.color.clone()
  const originalRoughness = roadSurface.roughness
  const palette = {
    moon: new THREE.Color(0x9ebdff),
    sunset: new THREE.Color(0xff9545),
    cloud: new THREE.Color(0xb3cbe1),
    blue: new THREE.Color(0x789cfa),
    cool: new THREE.Color(0x8faad6),
    dusk: new THREE.Color(0xffb182),
    midnight: new THREE.Color(0x172950),
    mist: new THREE.Color(0xb2c8d9),
    eveningMist: new THREE.Color(0x435679),
    hauntedNight: new THREE.Color(0x462058),
  }
  const sunTint = new THREE.Color(),
    nextTint = new THREE.Color(),
    haze = new THREE.Color()
  const clear = { angle: Math.PI / 2, elevation: 1, daylight: 1, twilight: 0, fog: 0, rain: 0 }
  return (game, camera, preset, weatherEnabled) => {
    // Blend by camera position so pausing freezes the transition and moving
    // backwards retraces it. Classic has only one section.
    const radius = 3
    const index = game?.sections.findIndex(section => section.end > game.view - radius)
    const from = game?.sections[index]
    const to = game?.sections[index + 1]
    const blend = to ? THREE.MathUtils.smoothstep(game.view - to.origin, -radius, radius) : 0
    const light = lighting[from?.environment] ?? lighting.City
    const nextLight = lighting[to?.environment] ?? light
    const {
      angle,
      elevation,
      daylight: day,
      twilight: dusk,
      rain: precipitation,
      fog,
    } = game ? skyState(game.weather, weatherEnabled) : clear
    const winter = from?.environment === snowVillage ? 1 - blend : to?.environment === snowVillage ? blend : 0
    const haunted = from?.environment === hauntedHill ? 1 - blend : to?.environment === hauntedHill ? blend : 0
    const snow = weatherEnabled ? winter * (0.74 + 0.26 * precipitation) : 0
    const rain = precipitation * (1 - winter)
    const cover = 0.82 * precipitation + 0.96 * fog
    const night = 1 - day
    const time = game?.weather.time ?? 0
    dome.visible = !!game
    scene.background = game ? null : clouds
    const u = dome.material.uniforms
    dome.position.copy(camera.position)
    u.time.value = time
    u.day.value = day
    u.dusk.value = dusk
    u.cover.value = cover
    const forest = from?.environment === 'Forest' ? 1 - blend : to?.environment === 'Forest' ? blend : 0
    insects.visible = preset.fireflies > 0 && forest > 0 && night > 0.01 && cover < 0.82
    if (insects.visible) {
      const section = from.environment === 'Forest' ? from : to
      insects.position.z = -section.origin * tile
      insects.material.uniforms.forest.value = forest
      insects.geometry.setDrawRange(0, preset.fireflies)
    }
    const side = Math.cos(angle) * (elevation < 0 ? -1 : 1)
    u.sun.value.set(-0.6 * side, 0.057 * Math.abs(elevation), -1).normalize()

    sun.position.set(game ? -12 * Math.cos(angle) : -7, 4 + 8 * Math.abs(elevation), 5)
    sun.color
      .copy(palette.moon)
      .lerp(sunTint.set(light.sunlight).lerp(nextTint.set(nextLight.sunlight), blend), day)
      .lerp(palette.sunset, dusk)
      .lerp(palette.cloud, cover)
    sun.intensity = (0.86 + 1.19 * day) * (1 - 0.78 * cover)
    ambient.color
      .set(0xfffdff)
      .lerp(palette.blue, night)
      .lerp(palette.dusk, dusk * 0.33)
      .lerp(palette.cool, cover * 0.63)
    ambient.groundColor.set(0xc3dbff).lerp(palette.eveningMist, night)
    ambient.intensity = lerp(1.38, 1.85, day) * (1 - 0.12 * cover * day)
    haze.set(light.fog).lerp(nextTint.set(nextLight.fog), blend)
    scene.fog.color.copy(palette.midnight).lerp(palette.hauntedNight, haunted).lerp(haze, day).lerp(palette.dusk, dusk)
    scene.fog.color.lerp(haze.copy(palette.eveningMist).lerp(palette.mist, day), cover)
    // Keep the nearest lanes legible even on the taller portrait camera.
    scene.fog.near = lerp(18, Math.max(13, camera.position.y + 4), fog)
    const visibility = lerp(light.distance, nextLight.distance, blend)
    scene.fog.far = lerp(Math.min(visibility, preset.far - 4), 42, fog + rain * 0.52)
    u.horizon.value.copy(scene.fog.color)
    shadow.opacity = 1 - 0.55 * cover - 0.23 * night
    roadSurface.roughness = lerp(originalRoughness, 0.24, rain)
    roadSurface.color.copy(base).multiplyScalar(1 - 0.3 * rain)
    field.visible = rain > 0.001 || snow > 0.001
    if (field.visible) {
      drops.visible = rain > 0.001
      drops.geometry.setDrawRange(0, preset.drops * 2)
      rings.visible = drops.visible && preset.ripples > 0
      rings.geometry.setDrawRange(0, preset.ripples)
      flakes.visible = snow > 0.001
      flakes.geometry.setDrawRange(0, preset.drops)
      uniforms.time.value = time
      uniforms.center.value.set(game.viewX * tile, -game.view * tile - 8)
      uniforms.strength.value = rain
      uniforms.snowfall.value = snow
    }
    return Math.min(1, night * 0.95 + rain * 0.5 + fog * 0.54 + haunted * 0.36)
  }
}
