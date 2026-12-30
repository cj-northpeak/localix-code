/** The pictures of the apps the fixtures' sessions are asked from: a letter, drawn for them. */
import type { AppPictures } from '@localix-code/contracts'

const MAIL = [
  'iVBORw0KGgoAAAANSUhEUgAAACgAAAAoCAYAAACM/rhtAAABSUlEQVR42u2YyU4CQRRF+Ry/zTjFKYrGgTjFKeiX',
  'umGNVxLiEM7tR3fBq8Su5CwIp+odmmZBDwb96tf32nifTEtRLupNB66YdmFjbV4z8bhXbUgiFvgiOYnmuGeJyfjA',
  'J0nJ+MBHSclw3IOECuDAewkVwIF3EojRx4yua36Om8WBtxKI+cEdIn+e4WZx4I0E4O+ALnGz12YWB46+rtRiFl6F',
  'QCj5bhYHXksAmq5I5Kr9es/M4sArCcDSAQ0fwM3iwEsJQPQrjN4CbhYHXkgA2t5r6JtZHHguAVjmlxpyzSwOPJMA',
  'lF5uFgcOJQDFA80sDjyVABQPNLM48EQCUDzQzOLAYwlA8UAziwOPJFQABx5KqAAOPJBQAf4/yb6kZHzgnqRkfOCu',
  'pGSa/7zvSEwi9uhjW3IS8QdIW9qwZto9htvU5hXTPxr+1+sTHLte3IS7m9EAAAAASUVORK5CYII=',
].join('')

export const APP_PICTURES: AppPictures = { 'com.apple.mail': MAIL }
