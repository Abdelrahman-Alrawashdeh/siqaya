import {filmWithPoster} from '../../../lib/media'
import {SignIn} from './sign-in'

export default function LoginPage() {
  return <SignIn video={filmWithPoster('siqaya-hero-cinematic')}/>
}
