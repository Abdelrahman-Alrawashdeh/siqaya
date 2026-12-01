import {filmWithPoster} from '../../../../lib/media'
import {SignIn} from '../../../auth/login/sign-in'

export default function ArabicLoginPage() {
  return <SignIn arabic video={filmWithPoster('siqaya-hero-cinematic')}/>
}
