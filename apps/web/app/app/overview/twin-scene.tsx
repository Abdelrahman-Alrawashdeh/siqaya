'use client'

import {useEffect,useRef,useState} from 'react'
import * as THREE from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {Box,Maximize2,Minimize2,RotateCcw,Scissors} from 'lucide-react'
import {useI18n} from '../i18n'

export type TwinValues = {tank:number|null,relay:boolean|null,soil?:number|null,airTemperature?:number|null,airHumidity?:number|null,light?:number|null,waterTemperature?:number|null,ph?:number|null}
type Part = {id:string,label:string,anchor:[number,number,number],view:{position:[number,number,number],target:[number,number,number]}}

const parts:Part[] = [
  {id:'tank',label:'Water tank',anchor:[-2.25,2.05,0],view:{position:[-5.2,3.2,5.2],target:[-2.25,1,0]}},
  {id:'pump',label:'Pump',anchor:[-0.85,0.95,0],view:{position:[-1.6,2.2,4.2],target:[-0.85,0.4,0]}},
  {id:'controller',label:'Controller (ESP32-S3)',anchor:[-0.95,1.15,-1.95],view:{position:[-2.4,2.4,1.6],target:[-0.95,0.7,-1.95]}},
  {id:'probe',label:'Soil moisture probe',anchor:[1.5,0.9,0],view:{position:[3.4,2.2,3.6],target:[1.5,0.2,0]}},
  {id:'climate',label:'Climate and light sensors',anchor:[3.15,1.55,-1.95],view:{position:[5.2,2.8,1.8],target:[3.15,1,-1.95]}},
]
export const partLabels = Object.fromEntries(parts.map(part=>[part.id,part.label]))
const HOME = {position:[7,5,8.5] as [number,number,number],target:[0,0.7,0] as [number,number,number]}

function leafGeometry(length:number,width:number) {
  const shape = new THREE.Shape()
  shape.moveTo(0,0)
  shape.bezierCurveTo(width*0.95,length*0.18,width*0.85,length*0.7,0,length)
  shape.bezierCurveTo(-width*0.85,length*0.7,-width*0.95,length*0.18,0,0)
  const geometry = new THREE.ExtrudeGeometry(shape,{depth:0.008,bevelEnabled:false,curveSegments:12})
  const position = geometry.attributes.position
  for (let i=0;i<position.count;i++) {
    const y = position.getY(i)
    position.setZ(i,position.getZ(i)+y*y*0.7)
  }
  geometry.computeVertexNormals()
  return geometry
}
function soilTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const context = canvas.getContext('2d')!
  context.fillStyle = '#5d4733'
  context.fillRect(0,0,256,256)
  for (let i=0;i<2600;i++) {
    const shade = 60+Math.random()*60
    context.fillStyle = 'rgba('+shade+','+(shade*0.78)+','+(shade*0.58)+','+(0.25+Math.random()*0.5)+')'
    context.fillRect(Math.random()*256,Math.random()*256,1+Math.random()*2.4,1+Math.random()*2.4)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(3,1)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

type Api = {update:(values:TwinValues)=>void,reset:()=>void,focus:(id:string|null)=>void,section:(on:boolean)=>void,quality:(level:'balanced'|'high')=>void}

export default function TwinScene({values,selected,onSelect}:{values:TwinValues,selected:string|null,onSelect:(id:string|null)=>void}) {
  const {t} = useI18n()
  const frame = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const markers = useRef<Record<string,HTMLButtonElement|null>>({})
  const api = useRef<Api|null>(null)
  const latest = useRef(values)
  const [available,setAvailable] = useState(true)
  const [section,setSection] = useState(false)
  const [high,setHigh] = useState(false)
  const [full,setFull] = useState(false)
  latest.current = values

  useEffect(()=>{
    const container = host.current
    if (!container) return
    let renderer:THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({antialias:true,alpha:true})
    } catch {
      setAvailable(false)
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.25))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.localClippingEnabled = true
    renderer.domElement.setAttribute('aria-hidden','true')
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const pmrem = new THREE.PMREMGenerator(renderer)
    const environment = pmrem.fromScene(new RoomEnvironment(),0.04).texture
    scene.environment = environment
    scene.environmentIntensity = 0.85
    const camera = new THREE.PerspectiveCamera(36,1,0.1,60)
    camera.position.set(...HOME.position)
    const key = new THREE.DirectionalLight('#ffffff',2.1)
    key.position.set(5,9,6)
    key.castShadow = true
    key.shadow.mapSize.set(1024,1024)
    key.shadow.camera.left = -7;key.shadow.camera.right = 7;key.shadow.camera.top = 7;key.shadow.camera.bottom = -7
    key.shadow.radius = 5
    key.shadow.bias = -0.0004
    scene.add(key)

    const render = ()=>{
      renderer.render(scene,camera)
      const width = container.clientWidth, height = container.clientHeight
      const vector = new THREE.Vector3()
      for (const part of parts) {
        const element = markers.current[part.id]
        if (!element) continue
        vector.set(...part.anchor).project(camera)
        const hidden = vector.z>1
        element.style.opacity = hidden?'0':'1'
        element.style.pointerEvents = hidden?'none':'auto'
        element.style.transform = 'translate('+((vector.x*0.5+0.5)*width)+'px,'+((-vector.y*0.5+0.5)*height)+'px) translate(-50%,-50%)'
      }
    }
    const controls = new OrbitControls(camera,renderer.domElement)
    controls.enableDamping = false
    controls.minDistance = 3
    controls.maxDistance = 18
    controls.maxPolarAngle = Math.PI/2.02
    controls.target.set(...HOME.target)
    controls.update()
    controls.addEventListener('change',render)

    const polymer = (color:string,roughness=0.55)=>new THREE.MeshPhysicalMaterial({color,roughness,metalness:0,clearcoat:0.2,clearcoatRoughness:0.5})
    const metal = new THREE.MeshPhysicalMaterial({color:'#aeb7b3',metalness:1,roughness:0.32})
    const dark = polymer('#2b3a34',0.6)
    const add = (geometry:THREE.BufferGeometry,material:THREE.Material,x:number,y:number,z:number,parent:THREE.Object3D=scene)=>{
      const mesh = new THREE.Mesh(geometry,material)
      mesh.position.set(x,y,z)
      parent.add(mesh)
      return mesh
    }
    function pipe(points:[number,number,number][],radius:number,material:THREE.Material=dark) {
      const curve = new THREE.CatmullRomCurve3(points.map(point=>new THREE.Vector3(...point)),false,'catmullrom',0.02)
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve,points.length*14,radius,14,false),material)
      scene.add(mesh)
      return mesh
    }

    // ground and base
    add(new THREE.CircleGeometry(14,64).rotateX(-Math.PI/2),new THREE.ShadowMaterial({opacity:0.22}),0,-0.221,0)
    const base = add(new THREE.BoxGeometry(8.2,0.22,5.6),polymer('#d4dbd7',0.7),0,-0.11,0)
    base.receiveShadow = true

    // reservoir: glass shell, water body, steel caps
    const glass = new THREE.MeshPhysicalMaterial({color:'#e8f4f1',transmission:0.97,thickness:0.25,ior:1.45,roughness:0.04,transparent:true,side:THREE.DoubleSide})
    add(new THREE.CylinderGeometry(0.8,0.8,1.85,64,1,true),glass,-2.25,1,0)
    add(new THREE.CylinderGeometry(0.84,0.84,0.1,64),metal,-2.25,0.05,0)
    add(new THREE.CylinderGeometry(0.84,0.84,0.1,64),metal,-2.25,1.95,0)
    add(new THREE.CylinderGeometry(0.1,0.1,0.14,24),dark,-2.25,2.04,0)
    const waterMaterial = new THREE.MeshPhysicalMaterial({color:'#2f9fcb',transmission:0.2,thickness:1.2,ior:1.333,roughness:0.03,transparent:true,opacity:0.92})
    const water = add(new THREE.CylinderGeometry(0.76,0.76,1.7,64),waterMaterial,-2.25,0.15,0)
    water.visible = false
    for (const side of [-1,1]) add(new THREE.CylinderGeometry(0.035,0.035,1.7,10),metal,-2.25+side*0.8,1,0)

    // pump: motor, volute, mounting plate
    const pumpBody = polymer('#6f7d75',0.45)
    const motor = add(new THREE.CylinderGeometry(0.28,0.28,0.62,40).rotateZ(Math.PI/2),pumpBody,-0.7,0.42,0)
    add(new THREE.CylinderGeometry(0.34,0.34,0.3,40).rotateX(Math.PI/2),metal,-1.08,0.42,0)
    add(new THREE.BoxGeometry(1.1,0.07,0.7),dark,-0.88,0.035,0)
    add(new THREE.CylinderGeometry(0.1,0.1,0.34,20),dark,-0.45,0.42,0).rotation.z = Math.PI/2

    // plumbing with soft bends
    pipe([[-2.25,0.18,0],[-2.25,0.23,0],[-1.6,0.23,0],[-1.25,0.42,0]],0.07)
    pipe([[-0.45,0.42,0],[0,0.3,0],[0.4,0.23,0],[2.1,0.23,0]],0.075)
    pipe([[2.1,0.23,-1.4],[2.1,0.23,1.4]],0.055)

    // grow beds
    const soilMap = soilTexture()
    const soilMaterial = new THREE.MeshStandardMaterial({map:soilMap,roughness:0.95,side:THREE.FrontSide})
    const sectionPlane = new THREE.Plane(new THREE.Vector3(0,0,-1),0)
    const leafMaterial = new THREE.MeshPhysicalMaterial({color:'#3f8f3c',roughness:0.5,side:THREE.DoubleSide,sheen:0.6,sheenColor:new THREE.Color('#bfe58a')})
    const leafGeo = leafGeometry(0.5,0.2)
    const rootMaterial = new THREE.MeshStandardMaterial({color:'#e6d8b5',roughness:0.8})
    const bedFrame = polymer('#33443d',0.6)
    const roots = new THREE.Group()
    roots.visible = false
    let frontBed:THREE.Object3D[] = []
    for (const z of [-1.4,0,1.4]) {
      const mark = scene.children.length
      const bed = add(new THREE.BoxGeometry(2.9,0.34,0.9),soilMaterial,1.2,0.17,z)
      if (z===0) bed.name = 'section-bed'
      add(new THREE.BoxGeometry(2.96,0.08,0.96),bedFrame,1.2,0.34,z)
      pipe([[0,0.4,z],[2.7,0.4,z]],0.03)
      for (const x of [0.3,0.9,1.5,2.1]) {
        const plant = new THREE.Group()
        plant.position.set(x,0.36,z+0.18)
        for (let i=0;i<7;i++) {
          const leaf = new THREE.Mesh(leafGeo,leafMaterial)
          leaf.rotation.set(-0.85-(i%3)*0.18,(i/7)*Math.PI*2+x,0,'YXZ')
          leaf.scale.setScalar(0.82+(i%3)*0.16)
          plant.add(leaf)
        }
        scene.add(plant)
      }
      if (z===1.4) frontBed = scene.children.slice(mark)
    }
    // roots (illustrative) inside the middle bed
    for (const x of [0.3,0.9,1.5,2.1]) {
      for (let i=0;i<5;i++) {
        const spread = (i-2)*0.11
        const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(x,0.34,0.18),new THREE.Vector3(x+spread*0.6,0.22,0.17+spread*0.4),new THREE.Vector3(x+spread,0.1,0.14+spread*0.6),new THREE.Vector3(x+spread*1.3,0.03,0.12+spread)])
        roots.add(new THREE.Mesh(new THREE.TubeGeometry(curve,14,0.012,6,false),rootMaterial))
      }
    }
    scene.add(roots)
    // soil probe
    add(new THREE.CylinderGeometry(0.035,0.035,0.7,16),metal,1.5,0.1,0.34)
    add(new THREE.BoxGeometry(0.14,0.16,0.1),dark,1.5,0.5,0.34)

    // controller enclosure with ESP32 module, on a post
    add(new THREE.CylinderGeometry(0.04,0.04,0.9,12),metal,-0.95,0.45,-1.95)
    add(new THREE.BoxGeometry(0.62,0.42,0.1),polymer('#e9eeeb',0.5),-0.95,0.98,-1.95)
    add(new THREE.BoxGeometry(0.46,0.28,0.02),polymer('#0f3a2a',0.4),-0.95,0.98,-1.89)
    add(new THREE.BoxGeometry(0.2,0.16,0.03),metal,-0.95,0.98,-1.87)
    // climate + light sensor mast
    add(new THREE.CylinderGeometry(0.035,0.035,1.3,12),metal,3.15,0.65,-1.95)
    add(new THREE.BoxGeometry(0.24,0.24,0.24),polymer('#e9eeeb',0.55),3.15,1.38,-1.95)
    add(new THREE.CylinderGeometry(0.07,0.07,0.03,24),polymer('#dfe5c8',0.3),3.15,1.52,-1.95)

    scene.traverse(object=>{if(object instanceof THREE.Mesh&&!(object.material instanceof THREE.ShadowMaterial)&&object.material!==glass&&object.material!==waterMaterial){object.castShadow = true;object.receiveShadow = true}})

    function size() {
      camera.aspect = container!.clientWidth/Math.max(container!.clientHeight,1)
      camera.updateProjectionMatrix()
      renderer.setSize(container!.clientWidth,container!.clientHeight,false)
      render()
    }
    const resize = new ResizeObserver(size)
    resize.observe(container)
    const contextLost = (event:Event)=>{event.preventDefault();setAvailable(false)}
    renderer.domElement.addEventListener('webglcontextlost',contextLost)

    let tween = 0
    function animateTo(position:[number,number,number],target:[number,number,number]) {
      cancelAnimationFrame(tween)
      const fromPosition = camera.position.clone(), fromTarget = controls.target.clone()
      const toPosition = new THREE.Vector3(...position), toTarget = new THREE.Vector3(...target)
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const duration = reduced ? 1 : 750
      const start = performance.now()
      const step = (now:number)=>{
        const raw = Math.min(1,(now-start)/duration)
        const eased = raw<0.5 ? 4*raw*raw*raw : 1-Math.pow(-2*raw+2,3)/2
        camera.position.lerpVectors(fromPosition,toPosition,eased)
        controls.target.lerpVectors(fromTarget,toTarget,eased)
        controls.update()
        render()
        if (raw<1) tween = requestAnimationFrame(step)
      }
      tween = requestAnimationFrame(step)
    }
    api.current = {
      update(data) {
        const fill = data.tank===null?0:Math.min(100,Math.max(0,data.tank))/100
        water.visible = fill>0
        water.scale.y = Math.max(fill,0.001)
        water.position.y = 0.15+0.85*fill
        const motorMaterial = motor.material as THREE.MeshPhysicalMaterial
        motorMaterial.color.set(data.relay===true?'#3f9d5a':data.relay===false?'#4f5f57':'#6f7d75')
        motorMaterial.emissive.set(data.relay===true?'#1d5a31':'#000000')
        render()
      },
      reset:()=>animateTo(HOME.position,HOME.target),
      focus:id=>{const part = parts.find(item=>item.id===id);if(part)animateTo(part.view.position,part.view.target);else animateTo(HOME.position,HOME.target)},
      section:on=>{
        const bed = scene.getObjectByName('section-bed') as THREE.Mesh
        sectionPlane.constant = 0.02
        soilMaterial.clippingPlanes = on?[sectionPlane]:[]
        soilMaterial.side = on?THREE.DoubleSide:THREE.FrontSide
        soilMaterial.needsUpdate = true
        roots.visible = on
        frontBed.forEach(object=>{object.visible = !on})
        if (on) animateTo([2.5,1.0,3.1],[1.5,0.2,0])
        void bed
        render()
      },
      quality:level=>{
        renderer.setPixelRatio(Math.min(window.devicePixelRatio,level==='high'?2:1.25))
        key.shadow.mapSize.set(level==='high'?2048:1024,level==='high'?2048:1024)
        key.shadow.map?.dispose();key.shadow.map = null
        size()
      },
    }
    api.current.update(latest.current)
    return ()=>{
      cancelAnimationFrame(tween)
      api.current = null
      resize.disconnect()
      renderer.domElement.removeEventListener('webglcontextlost',contextLost)
      controls.dispose()
      const materials = new Set<THREE.Material>()
      scene.traverse(object=>{
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose()
          materials.add(object.material)
        }
      })
      materials.forEach(item=>item.dispose())
      soilMap.dispose();leafGeo.dispose();environment.dispose();pmrem.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  },[])

  useEffect(()=>{api.current?.update(values)},[values])
  useEffect(()=>{api.current?.focus(selected)},[selected])
  useEffect(()=>{
    const onChange = ()=>setFull(document.fullscreenElement===frame.current)
    document.addEventListener('fullscreenchange',onChange)
    return ()=>document.removeEventListener('fullscreenchange',onChange)
  },[])

  if (!available) return <p role="status" className="notice warn">{t('3D view unavailable. Device readings are listed above.')}</p>
  return <div className="twin-frame" ref={frame}>
    <div className="twin-toolbar" role="toolbar" aria-label={t('3D view controls')}>
      <button type="button" className="button outline sm" onClick={()=>{onSelect(null);api.current?.reset()}}><RotateCcw size={14} aria-hidden="true"/>{t('Reset 3D view')}</button>
      <button type="button" className="button outline sm" aria-pressed={section} onClick={()=>{const next=!section;setSection(next);api.current?.section(next)}}><Scissors size={14} aria-hidden="true"/>{t('Root-zone section')}</button>
      <button type="button" className="button outline sm" aria-pressed={high} onClick={()=>{const next=!high;setHigh(next);api.current?.quality(next?'high':'balanced')}}><Box size={14} aria-hidden="true"/>{t(high?'High quality':'Balanced quality')}</button>
      <button type="button" className="button outline sm" onClick={()=>{if(document.fullscreenElement)void document.exitFullscreen();else void frame.current?.requestFullscreen()}}>{full?<Minimize2 size={14} aria-hidden="true"/>:<Maximize2 size={14} aria-hidden="true"/>}{t(full?'Exit fullscreen':'Fullscreen')}</button>
    </div>
    <div className="twin-scene" ref={host}>
      {parts.map(part=><button key={part.id} type="button" ref={element=>{markers.current[part.id]=element}} className="hotspot" data-selected={selected===part.id}
        aria-label={t('Inspect {name}',{name:t(part.label)})} aria-pressed={selected===part.id} onClick={()=>onSelect(selected===part.id?null:part.id)}><span/></button>)}
    </div>
  </div>
}
