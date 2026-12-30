import { writeFileSync } from "node:fs";

// The original foreground fills the 108 dp layer. Leave 18 dp on each
// side so the stethoscope fits inside Android's circular safe area.
const res = "android/app/src/main/res";
const icon = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground>
        <inset android:drawable="@mipmap/ic_launcher_foreground" android:inset="18dp"/>
    </foreground>
</adaptive-icon>
`;
for (const name of ["ic_launcher", "ic_launcher_round"]) {
  writeFileSync(`${res}/mipmap-anydpi-v26/${name}.xml`, icon);
}
writeFileSync(`${res}/values/ic_launcher_background.xml`, `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#FCD2E1</color>
</resources>
`);
