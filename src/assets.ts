import * as THREE from 'three'

export function sceneryFiles(folder: string) {
  const base = `${import.meta.env.BASE_URL}${folder}/`
  return {
    async binary(name: string) {
      const response = await fetch(base + name)
      if (!response.ok) throw new Error(`${name}: ${response.status} ${response.statusText}`)
      return response.arrayBuffer()
    },
    async photo(name: string, anisotropy = 1) {
      const texture = await new THREE.TextureLoader().loadAsync(base + name)
      texture.flipY = false
      texture.anisotropy = anisotropy
      return texture
    },
  }
}
