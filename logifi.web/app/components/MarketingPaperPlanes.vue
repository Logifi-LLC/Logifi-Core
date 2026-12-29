<template>
  <div
    class="paper-planes-container absolute inset-0 z-[1] pointer-events-none"
    aria-hidden="true"
    style="height: 100%"
  >
    <div class="paper-plane plane-1">
      <svg width="64" height="64" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M3 3l18 9-18 9 3-9-3-9z" fill="currentColor" :class="planeColor(0)" style="opacity: 0.5" />
      </svg>
    </div>

    <div class="paper-plane plane-2">
      <svg width="56" height="56" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M3 3l18 9-18 9 3-9-3-9z" fill="currentColor" :class="planeColor(1)" style="opacity: 0.45" />
      </svg>
    </div>

    <div class="paper-plane plane-3">
      <svg width="52" height="52" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M3 3l18 9-18 9 3-9-3-9z" fill="currentColor" :class="planeColor(2)" style="opacity: 0.4" />
      </svg>
    </div>

    <div class="paper-plane plane-4">
      <svg width="72" height="72" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M3 3l18 9-18 9 3-9-3-9z" fill="currentColor" :class="planeColor(3)" style="opacity: 0.55" />
      </svg>
    </div>

    <div class="paper-plane plane-5">
      <svg width="60" height="60" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M3 3l18 9-18 9 3-9-3-9z" fill="currentColor" :class="planeColor(4)" style="opacity: 0.48" />
      </svg>
    </div>

    <div class="paper-plane plane-6">
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M3 3l18 9-18 9 3-9-3-9z" fill="currentColor" :class="planeColor(5)" style="opacity: 0.42" />
      </svg>
    </div>

    <div class="paper-plane plane-7">
      <svg width="58" height="58" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M3 3l18 9-18 9 3-9-3-9z" fill="currentColor" :class="planeColor(6)" style="opacity: 0.46" />
      </svg>
    </div>

    <div class="paper-plane plane-8">
      <svg width="50" height="50" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M3 3l18 9-18 9 3-9-3-9z" fill="currentColor" :class="planeColor(7)" style="opacity: 0.38" />
      </svg>
    </div>

    <div class="paper-plane plane-9">
      <svg width="54" height="54" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M3 3l18 9-18 9 3-9-3-9z" fill="currentColor" :class="planeColor(8)" style="opacity: 0.44" />
      </svg>
    </div>

    <div class="paper-plane plane-10">
      <svg width="62" height="62" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M3 3l18 9-18 9 3-9-3-9z" fill="currentColor" :class="planeColor(9)" style="opacity: 0.42" />
      </svg>
    </div>

    <div class="paper-plane plane-11">
      <svg width="50" height="50" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M3 3l18 9-18 9 3-9-3-9z" fill="currentColor" :class="planeColor(10)" style="opacity: 0.4" />
      </svg>
    </div>

    <div class="paper-plane plane-12">
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M3 3l18 9-18 9 3-9-3-9z" fill="currentColor" :class="planeColor(11)" style="opacity: 0.38" />
      </svg>
    </div>
  </div>
</template>

<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    /** Plane accent colors. Default blue matches the Logifi homepage. */
    accent?: 'blue' | 'slate'
  }>(),
  { accent: 'blue' },
)

const BLUE_CLASSES = [
  'text-blue-400',
  'text-blue-400',
  'text-blue-300',
  'text-blue-300',
  'text-blue-400',
  'text-blue-500',
  'text-blue-400',
  'text-blue-400',
  'text-blue-400',
  'text-blue-300',
  'text-blue-400',
  'text-blue-500',
] as const

const SLATE_CLASSES = [
  'text-slate-400',
  'text-slate-300',
  'text-slate-500',
  'text-slate-300',
  'text-slate-400',
  'text-slate-500',
  'text-slate-400',
  'text-slate-300',
  'text-slate-400',
  'text-slate-300',
  'text-slate-400',
  'text-slate-500',
] as const

function planeColor(index: number): string {
  const palette = props.accent === 'slate' ? SLATE_CLASSES : BLUE_CLASSES
  return palette[index] ?? palette[0]
}
</script>

<style scoped>
.paper-planes-container {
  overflow: visible;
  pointer-events: none;
}

.paper-plane {
  position: absolute;
  will-change: transform;
  background: none !important;
}

.paper-plane svg {
  display: block;
  background: none !important;
  overflow: visible;
}

.plane-1 {
  top: 10%;
  left: -8%;
  offset-path: path('M 0 0 Q 200 -150 400 -80 Q 600 150 800 80 Q 1000 -120 1200 120');
  offset-rotate: auto;
  animation: path-1 60s ease-in-out infinite;
}

@keyframes path-1 {
  0% {
    offset-distance: 0%;
  }
  100% {
    offset-distance: 100%;
  }
}

.plane-2 {
  top: 35%;
  left: 105%;
  offset-path: path('M 0 0 Q -250 -120 -500 -80 Q -700 100 -900 200 Q -1050 120 -1150 -50');
  offset-rotate: auto;
  animation: path-2 45s ease-in-out infinite;
}

@keyframes path-2 {
  0% {
    offset-distance: 0%;
  }
  100% {
    offset-distance: 100%;
  }
}

.plane-3 {
  top: 55%;
  left: -8%;
  offset-path: path('M 0 0 Q 300 -200 600 -150 Q 900 80 1150 200');
  offset-rotate: auto;
  animation: path-3 35s linear infinite;
}

@keyframes path-3 {
  0% {
    offset-distance: 0%;
  }
  100% {
    offset-distance: 100%;
  }
}

.plane-4 {
  top: 8%;
  left: 105%;
  offset-path: path('M 0 0 Q -300 180 -600 120 Q -850 -80 -1050 -150');
  offset-rotate: auto;
  animation: path-4 50s ease-in-out infinite;
}

@keyframes path-4 {
  0% {
    offset-distance: 0%;
  }
  100% {
    offset-distance: 100%;
  }
}

.plane-5 {
  top: 45%;
  left: -12%;
  offset-path: path('M 0 0 Q 250 -180 550 -250 Q 850 -180 1050 50 Q 1100 120 1150 180');
  offset-rotate: auto;
  animation: path-5 55s ease-in-out infinite;
}

@keyframes path-5 {
  0% {
    offset-distance: 0%;
  }
  100% {
    offset-distance: 100%;
  }
}

.plane-6 {
  top: 5%;
  right: 5%;
  offset-path: path('M 0 0 Q -150 100 -300 150 Q -400 120 -450 100');
  offset-rotate: auto;
  animation: path-6 40s ease-in-out infinite;
}

@keyframes path-6 {
  0% {
    offset-distance: 0%;
  }
  100% {
    offset-distance: 100%;
  }
}

.plane-7 {
  top: 50%;
  left: -10%;
  offset-path: path('M 0 0 Q 300 -80 650 -50 Q 800 0 950 30');
  offset-rotate: auto;
  animation: path-7 48s ease-in-out infinite;
}

@keyframes path-7 {
  0% {
    offset-distance: 0%;
  }
  100% {
    offset-distance: 100%;
  }
}

.plane-8 {
  top: 75%;
  right: -8%;
  offset-path: path('M 0 0 Q -200 80 -450 120 Q -700 80 -950 -50');
  offset-rotate: auto;
  animation: path-8 52s ease-in-out infinite;
}

@keyframes path-8 {
  0% {
    offset-distance: 0%;
  }
  100% {
    offset-distance: 100%;
  }
}

.plane-9 {
  top: 22%;
  left: -8%;
  offset-path: path('M 0 0 Q 220 -70 480 -30 Q 700 40 920 0');
  offset-rotate: auto;
  animation: path-9 47s ease-in-out infinite;
}

@keyframes path-9 {
  0% {
    offset-distance: 0%;
  }
  100% {
    offset-distance: 100%;
  }
}

.plane-10 {
  top: 66%;
  right: -8%;
  offset-path: path('M 0 0 Q -220 60 -480 40 Q -720 -30 -960 -80');
  offset-rotate: auto;
  animation: path-10 56s ease-in-out infinite;
}

@keyframes path-10 {
  0% {
    offset-distance: 0%;
  }
  100% {
    offset-distance: 100%;
  }
}

.plane-11 {
  top: 84%;
  left: -8%;
  offset-path: path('M 0 0 Q 260 -90 540 -40 Q 780 20 1000 60');
  offset-rotate: auto;
  animation: path-11 49s ease-in-out infinite;
}

@keyframes path-11 {
  0% {
    offset-distance: 0%;
  }
  100% {
    offset-distance: 100%;
  }
}

.plane-12 {
  top: 93%;
  right: -6%;
  offset-path: path('M 0 0 Q -180 -50 -420 -90 Q -640 -40 -880 10');
  offset-rotate: auto;
  animation: path-12 54s ease-in-out infinite;
}

@keyframes path-12 {
  0% {
    offset-distance: 0%;
  }
  100% {
    offset-distance: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .paper-plane {
    animation: none !important;
    opacity: 0.2 !important;
  }

  .plane-1 {
    top: 15%;
    left: 15%;
    transform: rotate(45deg);
  }
  .plane-2 {
    top: 40%;
    right: 20%;
    transform: rotate(180deg);
  }
  .plane-3 {
    top: 60%;
    left: 25%;
    transform: rotate(90deg);
  }
  .plane-4 {
    top: 12%;
    right: 30%;
    transform: rotate(225deg);
  }
  .plane-5 {
    top: 50%;
    left: 45%;
    transform: rotate(135deg);
  }
  .plane-6 {
    top: 8%;
    right: 8%;
    transform: rotate(90deg);
  }
  .plane-7 {
    top: 55%;
    left: 35%;
    transform: rotate(60deg);
  }
  .plane-8 {
    top: 75%;
    right: 25%;
    transform: rotate(200deg);
  }
  .plane-9 {
    top: 22%;
    left: 12%;
    transform: rotate(40deg);
  }
  .plane-10 {
    top: 66%;
    right: 14%;
    transform: rotate(170deg);
  }
  .plane-11 {
    top: 84%;
    left: 20%;
    transform: rotate(80deg);
  }
  .plane-12 {
    top: 93%;
    right: 18%;
    transform: rotate(200deg);
  }
}

@media (max-width: 767px) {
  .plane-12 {
    top: 83%;
  }
}
</style>
