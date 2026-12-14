import Svg, { Path } from 'react-native-svg'

/** Crisp four-color Google "G" emblem for auth buttons. */
export function GoogleMark({ monochromeColor, size = 20 }: { monochromeColor?: string; size?: number }) {
  return (
    <Svg height={size} viewBox="0 0 24 24" width={size}>
      <Path
        d="M21.8 12.23c0-.71-.06-1.4-.18-2.05H12v3.87h5.49a4.7 4.7 0 0 1-2.04 3.08v2.56h3.3c1.93-1.78 3.05-4.4 3.05-7.46Z"
        fill={monochromeColor ?? '#4285F4'}
      />
      <Path
        d="M12 22c2.75 0 5.06-.91 6.75-2.46l-3.3-2.56c-.91.61-2.08.97-3.45.97-2.65 0-4.9-1.79-5.7-4.2H2.89v2.64A10 10 0 0 0 12 22Z"
        fill={monochromeColor ?? '#34A853'}
      />
      <Path
        d="M6.3 13.75A6.01 6.01 0 0 1 5.99 12c0-.61.11-1.2.31-1.75V7.61H2.89A10 10 0 0 0 2 12c0 1.61.39 3.14 1.07 4.39l3.23-2.64Z"
        fill={monochromeColor ?? '#FBBC05'}
      />
      <Path
        d="M12 6.05c1.5 0 2.84.51 3.9 1.53l2.92-2.92C17.05 3.01 14.74 2 12 2A10 10 0 0 0 2.89 7.61l3.41 2.64c.8-2.41 3.05-4.2 5.7-4.2Z"
        fill={monochromeColor ?? '#EA4335'}
      />
    </Svg>
  )
}
