$ErrorActionPreference = "Stop"
$qaDir = $PSScriptRoot
$presDir = Split-Path $qaDir
$src = Join-Path $presDir "TRIP_Thread_최종발표_초안.pptx"
$copy = Join-Path $qaDir "_qa_readonly_copy.pptx"

if (!(Test-Path -LiteralPath $src)) {
    throw "Source PPTX not found: $src"
}

$hadPpt = @(Get-Process POWERPNT -ErrorAction SilentlyContinue).Count -gt 0
Copy-Item -LiteralPath $src -Destination $copy -Force
Set-ItemProperty -LiteralPath $copy -Name IsReadOnly -Value $true

$app = New-Object -ComObject PowerPoint.Application
$doc = $null
$rows = [System.Collections.Generic.List[Object]]::new()
$notes = [System.Collections.Generic.List[Object]]::new()

function Measure-ShapeText($shape, $sn, $tag, $isCell=$false) {
    if (!$shape.HasTextFrame -or !$shape.TextFrame.HasText) { return }
    $t = $shape.TextFrame2.TextRange
    $l = $shape.Left
    $r = $l + $shape.Width
    $top = $shape.Top
    $bottom = $top + $shape.Height
    if ($isCell) { $l = 0; $r = $shape.Width; $top = -$shape.Height / 2; $bottom = $shape.Height / 2 }
    $overL = $l - $t.BoundLeft
    $overR = ($t.BoundLeft + $t.BoundWidth) - $r
    $overT = $top - $t.BoundTop
    $overB = ($t.BoundTop + $t.BoundHeight) - $bottom
    $over = [Math]::Max([Math]::Max($overL, $overR), [Math]::Max($overT, $overB))
    $offsetX = 0; $offsetY = 0
    if ($isCell) { $offsetX = $shape.Left; $offsetY = $shape.Top + $shape.Height / 2 }
    $rows.Add([PSCustomObject]@{
        sn = $sn
        tag = $tag
        text = $t.Text
        shapeW = [math]::Round($shape.Width, 2)
        shapeH = [math]::Round($shape.Height, 2)
        boundW = [math]::Round($t.BoundWidth, 2)
        boundH = [math]::Round($t.BoundHeight, 2)
        rightSlack = [math]::Round(($r - ($t.BoundLeft + $t.BoundWidth)), 2)
        left = [math]::Round(($offsetX + $t.BoundLeft), 2)
        top = [math]::Round(($offsetY + $t.BoundTop), 2)
        right = [math]::Round(($offsetX + $t.BoundLeft + $t.BoundWidth), 2)
        bottom = [math]::Round(($offsetY + $t.BoundTop + $t.BoundHeight), 2)
        overflow = [math]::Round($over, 2)
        wordWrap = $shape.TextFrame.WordWrap
    })
}

try {
    # Open(FileName, ReadOnly=-1, Untitled=0, WithWindow=0)
    $doc = $app.Presentations.Open($copy, -1, 0, 0)
    Write-Output "Opened slides: $($doc.Slides.Count) | Size: $($doc.PageSetup.SlideWidth) x $($doc.PageSetup.SlideHeight) pt"
    foreach ($slide in $doc.Slides) {
        $sn = $slide.SlideIndex
        $outPng = Join-Path $qaDir ("slide_{0:00}.png" -f $sn)
        $slide.Export($outPng, "PNG", 1920, 1080)

        $noteText = ""
        if ($slide.HasNotesPage) {
            foreach ($ns in $slide.NotesPage.Shapes) {
                if ($ns.PlaceholderFormat.Type -eq 2 -and $ns.HasTextFrame) {
                    $noteText = $ns.TextFrame.TextRange.Text
                }
            }
        }
        $notes.Add([PSCustomObject]@{ sn = $sn; note = $noteText })

        foreach ($shape in $slide.Shapes) {
            if ($shape.HasTable) {
                $tab = $shape.Table
                for ($i = 1; $i -le $tab.Rows.Count; $i++) {
                    for ($j = 1; $j -le $tab.Columns.Count; $j++) {
                        Measure-ShapeText $tab.Cell($i, $j).Shape $sn "$($shape.Name) [$i,$j]" $true
                    }
                }
            } else {
                Measure-ShapeText $shape $sn $shape.Name $false
            }
        }
    }
} finally {
    if ($null -ne $doc) { $doc.Close() }
    if (!$hadPpt) {
        try {
            if ($app.Presentations.Count -eq 0) { $app.Quit() }
        } catch {}
    }
    [void][Runtime.InteropServices.Marshal]::ReleaseComObject($app)
    if (Test-Path -LiteralPath $copy) {
        Set-ItemProperty -LiteralPath $copy -Name IsReadOnly -Value $false
        Remove-Item -LiteralPath $copy -Force
    }
}

$rows | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $qaDir "qa_bounds.json") -Encoding UTF8
$notes | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $qaDir "qa_notes.json") -Encoding UTF8

Write-Output "Measured text frames/cells: $($rows.Count)"
$overlaps = 0
foreach ($group in ($rows | Group-Object sn)) {
    $g = $group.Group
    for ($a = 0; $a -lt $g.Count; $a++) {
        for ($b = $a + 1; $b -lt $g.Count; $b++) {
            $ox = [math]::Min($g[$a].right, $g[$b].right) - [math]::Max($g[$a].left, $g[$b].left)
            $oy = [math]::Min($g[$a].bottom, $g[$b].bottom) - [math]::Max($g[$a].top, $g[$b].top)
            if ($ox -gt 0.5 -and $oy -gt 0.5) {
                $overlaps++
                Write-Output ("OVERLAP S{0:00}: {1} vs {2} (dx={3:N1}, dy={4:N1})" -f [int]$group.Name, $g[$a].tag, $g[$b].tag, $ox, $oy)
            }
        }
    }
}
Write-Output "Total text overlaps: $overlaps"
Write-Output "Overflows > 0.5pt:"
$rows | Where-Object { $_.overflow -gt 0.5 } | Select-Object sn, tag, overflow, rightSlack | Format-Table -AutoSize
Write-Output "Tight right slack (< 8pt, excluding right/center or short labels):"
$rows | Where-Object { $_.rightSlack -lt 8 -and $_.shapeW -gt 80 } | Select-Object sn, tag, shapeW, boundW, rightSlack, overflow | Format-Table -AutoSize
