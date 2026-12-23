param([switch]$Fallback)
$ErrorActionPreference = "Stop"
$base = Split-Path $PSScriptRoot
$src = (Get-ChildItem -LiteralPath $base -Filter "TRIP_Thread_*.pptx" | Select-Object -First 1).FullName
$prefix = ""
if ($Fallback) {
  $src = Join-Path $PSScriptRoot "fallback-test.pptx"
  $prefix = "fallback_"
}
$copy = Join-Path $PSScriptRoot "builder-check.pptx"
Copy-Item -LiteralPath $src -Destination $copy -Force
$app = New-Object -ComObject PowerPoint.Application
$doc = $null
$global:rows = [System.Collections.Generic.List[Object]]::new()
function Measure-DeckText($shape,$sn,$tag,$cell=$false) {
  if (!$shape.HasTextFrame -or !$shape.TextFrame.HasText) { return }
  $t = $shape.TextFrame2.TextRange
  $l = $shape.Left
  $r = $l + $shape.Width
  $top = $shape.Top
  $bottom = $top + $shape.Height
  if ($cell) { $l=0; $r=$shape.Width; $top=-$shape.Height/2; $bottom=$shape.Height/2 }
  $over = [Math]::Max([Math]::Max(($l-$t.BoundLeft),($t.BoundLeft+$t.BoundWidth-$r)),[Math]::Max(($top-$t.BoundTop),($t.BoundTop+$t.BoundHeight-$bottom)))
  $offsetX=0; $offsetY=0
  if ($cell) { $offsetX=$shape.Left; $offsetY=$shape.Top+$shape.Height/2 }
  $global:rows.Add([PSCustomObject]@{sn=$sn;tag=$tag; text=$t.Text; left=($offsetX+$t.BoundLeft); top=($offsetY+$t.BoundTop); right=($offsetX+$t.BoundLeft+$t.BoundWidth); bottom=($offsetY+$t.BoundTop+$t.BoundHeight); overflow=[math]::Round($over,2)})
}
try {
  $doc = $app.Presentations.Open($copy,-1,0,0)
  foreach ($slide in $doc.Slides) {
    $sn = $slide.SlideIndex
    $slide.Export((Join-Path $PSScriptRoot ("$($prefix)proof{0:00}.png" -f $sn)),"PNG",960,540)
    foreach ($shape in $slide.Shapes) {
      if ($shape.HasTable) {
        $tab=$shape.Table
        for($i=1;$i -le $tab.Rows.Count;$i++) {
          for($j=1;$j -le $tab.Columns.Count;$j++) {
            Measure-DeckText $tab.Cell($i,$j).Shape $sn "$($shape.Name) $i $j" $true
          }
        }
      } else {Measure-DeckText $shape $sn $shape.Name}
    }
  }
} finally {
  if ($null -ne $doc) { $doc.Close() }
  [void][Runtime.InteropServices.Marshal]::ReleaseComObject($app)
}
$global:rows | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $PSScriptRoot "$($prefix)office_bounds.json") -Encoding UTF8
"Text frames and table cells: $($global:rows.Count)"
foreach($group in ($global:rows | Group-Object sn)){
    $g = $group.Group
    for ($a=0;$a -lt $g.Count;$a++){
      for ($b=$a+1;$b -lt $g.Count;$b++){
        if ([math]::Min($g[$a].right,$g[$b].right)-[math]::Max($g[$a].left,$g[$b].left) -gt 0.5 -and [math]::Min($g[$a].bottom,$g[$b].bottom)-[math]::Max($g[$a].top,$g[$b].top) -gt 0.5) {
          "Text overlap on $($group.Name) $($g[$a].tag) vs $($g[$b].tag)"
        }
      }
    }
}
$global:rows | Where-Object { $_.overflow -gt 0.5 } | Select-Object sn,tag,overflow | Format-Table -AutoSize
Remove-Item -LiteralPath $copy
