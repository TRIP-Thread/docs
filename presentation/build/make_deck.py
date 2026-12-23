"""Run with python -B build/make_deck.py from any working directory."""
from pathlib import Path
from io import BytesIO
from zipfile import ZipFile
from itertools import combinations
import re, json, sys
from PIL import Image, ImageFont
from pptx import Presentation
from pptx.util import Pt
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR, MSO_AUTO_SIZE
from pptx.enum.shapes import MSO_CONNECTOR
from pptx.dml.color import RGBColor
from pptx.oxml.xmlchemy import OxmlElement
from pptx.opc.package import Part
from pptx.opc.packuri import PackURI
from lxml import etree as ET

B=Path(__file__).resolve().parent
P=B.parent
A=P/"assets"
dest=P/"TRIP_Thread_최종발표_초안.pptx"
src=(P/"01_outline_and_script.md").read_text("utf-8-sig")
script=[re.sub(r"[\x60*]","",t.strip()) for t in re.findall(r"^  > (.+)$",src,re.M)]
timing=[[re.sub(r"\*","",v.strip()) for v in row.split("|")[1:-1]] for row in src.splitlines() if re.match(r"^\| \*\*\d\d\*\*",row)]
assert len(script)==len(timing)==15
deck=Presentation()
deck.slide_width=Pt(960)
deck.slide_height=Pt(540)
deck._element.sldSz.set("type","screen16x9")
deck.core_properties.title="TRIP Thread 최종 발표"
deck.core_properties.author="양유진 · 배형준"
deck.core_properties.subject="SSAFY 16기 최종 관통 프로젝트"
url="http://43.201.17.144"
ink,teal,paper,mint,dim,linec="192B2C","087E78","F6F8F7","E8F5F2","5C6F70","D6E2E0"
deep,sea,light,faint,warm="112224","71D4CA","F4FBFA","BDCFCE","FF9871"
mono="Cascadia Mono"
sans="Noto Sans KR"
color=RGBColor.from_string
left,center,right=PP_ALIGN.LEFT,PP_ALIGN.CENTER,PP_ALIGN.RIGHT
warnings=[]
used=[]
svg_sources=[]
fonts={}
def measure(t,pt,bold,face):
    path="C:/Windows/Fonts/"+(("consolab.ttf" if bold else "consola.ttf") if face in (mono,"Consolas") else ("NotoSansKR-Bold.ttf" if bold else "NotoSansKR-Regular.ttf"))
    if path not in fonts: fonts[path]=ImageFont.truetype(path,200)
    return max((fonts[path].getlength(row) for row in t.split("\n")),default=0)*pt/200

def typein(tf,t,pt,fg,bold=False,align=left,face=sans,margin=0):
    tf.clear()
    tf.margin_left=tf.margin_right=Pt(margin)
    tf.margin_top=tf.margin_bottom=Pt(0)
    tf.vertical_anchor=MSO_ANCHOR.MIDDLE
    tf.word_wrap=True
    tf.auto_size=MSO_AUTO_SIZE.NONE
    for i,row in enumerate(t.split("\n")):
        p=tf.add_paragraph() if i else tf.paragraphs[0]
        p.alignment=align
        p.space_after=p.space_before=Pt(0)
        p.line_spacing=Pt(pt*1.38)
        r=p.add_run()
        r.text=row
        r.font.name=face
        r.font.size=Pt(pt)
        r.font.bold=bold
        r.font.color.rgb=color(fg)
        rp=r._r.get_or_add_rPr()
        rp.set("lang","ko-KR")
        ea=OxmlElement("a:ea")
        ea.set("typeface",sans)
        rp.append(ea)
def check(t,w,h,size,bold,face):
    real=measure(t,size,bold,face)
    if real > w*.978 or h < size*1.22*(t.count("\n")+1):
        warnings.append([n,t,round(real,1),w,round(h,1)])
def box(x,y,w,h,t,size=17,fg=None,b=False,align=left,face=sans,name=None,bg=None,margin=0):
    z=s.shapes.add_textbox(Pt(x),Pt(y),Pt(w),Pt(h))
    z.name=name or t.split("\n")[0][:45]
    typein(z.text_frame,t,size,fg or main,b,align,face,margin)
    if bg:
        z.fill.solid()
        z.fill.fore_color.rgb=color(bg)
    check(t,w-2*margin,h,size,b,face)
    return z
def rule(x,y,x2,y2,c=None,width=1):
    z=s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT,Pt(x),Pt(y),Pt(x2),Pt(y2))
    z.line.color.rgb=color(c or border)
    z.line.width=Pt(width)
    z.shadow.inherit=False
    z.name="구분선"
    return z
def qr(x,y,d):
    pic=s.shapes.add_picture(str(A/"qr_trip_thread_live.png"),Pt(x),Pt(y),Pt(d),Pt(d))
    pic.name="실서비스 QR"
    pic.click_action.hyperlink.address=url
    pic._element.nvPicPr.cNvPr.set("descr",url)
def link(x,y,w,sz=14,al=left):
    z=box(x,y,w,26,url,sz,main,True,al,mono)
    z.click_action.hyperlink.address=url
def diagram(num,x,y,w,h):
    files=sorted(A.glob("diagram_%02d_*_stage.png"%num)) or sorted(A.glob("diagram_%02d_*.png"%num))
    file=files[0]
    used.append(file.name)
    with Image.open(file) as im:
        iw,ih=im.size
    scale=min(w/iw,h/ih)
    ww,hh=iw*scale,ih*scale
    z=s.shapes.add_picture(str(file),Pt(x+(w-ww)/2),Pt(y+(h-hh)/2),Pt(ww),Pt(hh))
    z.name=file.stem
    attach_source(z,file.with_suffix(".svg"))

def attach_source(z,svg):
    # Keep the PNG as the projector-safe rendition. Include a related SVG source
    # in ppt/media for editing outside PowerPoint, without reinterpreting SVG CSS.
    if svg.exists():
        part=Part(PackURI("/ppt/media/"+svg.name),"image/svg+xml",deck.part.package,svg.read_bytes())
        s.part.relate_to(part,"urn:tripthread:relationships:diagramSource")
        z._element.nvPicPr.cNvPr.set("descr",f"{ET.parse(str(svg)).getroot().get('aria-label',z.name)} / 원본 ppt/media/{svg.name}")
        svg_sources.append(svg.name)
def grid(x,y,widths,heights,rows,name,style,pad=8):
    shape=s.shapes.add_table(len(rows),len(widths),Pt(x),Pt(y),Pt(sum(widths)),Pt(sum(heights)))
    shape.name=name
    ta=shape.table
    ta.first_row=ta.horz_banding=False
    for j,w in enumerate(widths): ta.columns[j].width=Pt(w)
    for i,(ht,rr) in enumerate(zip(heights,rows)):
        ta.rows[i].height=Pt(ht)
        for j,t in enumerate(rr):
            cell=ta.cell(i,j)
            bg,fg,sz,b,al,face=style(i,j)
            cell.margin_top=cell.margin_bottom=Pt(0)
            cell.margin_left=cell.margin_right=Pt(pad)
            cell.fill.solid()
            cell.fill.fore_color.rgb=color(bg)
            cell.vertical_anchor=MSO_ANCHOR.MIDDLE
            typein(cell.text_frame,t,sz,fg,b,al,face)
            check(t,widths[j]-2*pad,ht,sz,b,face)
            props=cell._tc.get_or_add_tcPr()
            for side in ["L","R","T","B"]:
                ln=OxmlElement("a:ln"+side)
                ln.set("w",str(int(Pt(.8))))
                if side=="B":
                    fill=OxmlElement("a:solidFill")
                    rgb=OxmlElement("a:srgbClr")
                    rgb.set("val",linec)
                    fill.append(rgb)
                    ln.append(fill)
                else: ln.append(OxmlElement("a:noFill"))
                props.insert(0,ln)
    return shape
def start(section="",title="",dark=False,extra=""):
    global s,n,main,muted,accent,border
    s=deck.slides.add_slide(deck.slide_layouts[6])
    n=len(deck.slides)
    main,muted,accent,border=(light,faint,sea,"355457") if dark else (ink,dim,teal,linec)
    s.background.fill.solid()
    s.background.fill.fore_color.rgb=color(deep if dark else paper)
    _,_,_,secs,el,who,_=timing[n-1]
    if n==9: who="발표자 B (도입) · 영상 재생"
    if n==13: who="발표자 A / B"
    body=f"권장 발표자  {who}     배정 시간  {secs}     누적  {el}\n\n{script[n-1]}"
    if extra: body+="\n\n[편집 메모] "+extra
    s.notes_slide.notes_text_frame.text=body
    if n==1: return
    box(46,18,860,23,section,13,accent,True,name="목차")
    box(45,43,873,46,title,28,main,True,name="제목")
    rule(46,99,113,99,accent,2)
    rule(113,99,914,99)
    box(46,501,250,22,"TRIP Thread",11,muted,True,name="바닥글")
    box(819,501,95,22,f"{n:02} / 15",11,muted,False,right,mono,name="쪽 번호",margin=7)

# 01
start()
# Embed only the right-hand map region; none of the preview's other layers.
with Image.open(A/"preview_slide_01_cover.png") as im:
    crop=im.crop((1040,0,1920,1000))
    stream=BytesIO()
    crop.save(stream,"PNG")
    stream.seek(0)
pic=s.shapes.add_picture(stream,Pt(520),Pt(0),Pt(440),Pt(500))
pic.name="서귀포 동행 합류 경로"
attach_source(pic,A/"cover_route.svg")
box(520,500,440,40,"서귀포시     33°15′N   126°33′E",15,sea,True,center,bg=deep)
box(46,38,456,29,"SSAFY 16기 최종 관통 프로젝트",15,teal,True)
box(43,119,460,94,"TRIP Thread",59,ink,True,name="제목")
rule(47,222,151,222,teal,2.8)
rule(151,222,490,222)
box(46,241,471,84,"사진에서 발견한 장소를 동행과 공유하고\nAI와 함께 여행 일정을 만듭니다",23,ink,True)
box(46,337,461,34,"장소 중심 AI 소셜 여행 계획 플랫폼",17,dim)
rule(46,410,490,410)
box(46,431,190,35,"양유진 · 배형준",19,ink,True)
box(46,468,182,24,"2026.12.08 ~ 2026.12.23",13,dim)
qr(238,430,76)
box(328,437,186,26,"실서비스 체험",13,teal,True)
link(328,465,182,13.4)

# 02
start("01  기획 배경과 목표","사진에서 찾은 장소를 공동 일정까지 잇는 방법")
box(46,131,364,35,"왜 한 사람이 일정을 다시 정리할까?",19,ink,True)
box(46,195,369,90,"“분명히 채팅방에 보냈는데,\n그 카페 이름이 뭐였지?”",24,ink,True)
box(46,307,367,80,"SNS에서 본 사진을 지도에서 다시 찾고,\n대화에 묻힌 링크를 누군가가 모아\n일정표로 옮겨야 했습니다.",16.5,dim)
rule(46,407,400,407)
box(46,417,365,56,"5-Why 분석 결과, 앱을 바꿀 때마다\n장소 정보가 끊기는 게 원인이었습니다.",16,teal,True)
rule(425,132,425,473)
box(454,131,463,35,"사진과 채팅, 일정을 잇는 장소 ID",20,teal,True)
for i,(label,text) in enumerate([
("발견","사진마다 실제 장소의 place_id를 연결합니다."),
("공유","여행방 전용 채팅에서 공유한 장소를 모읍니다."),
("협업","여행방별 공동 일정에서 동시 수정을 감지합니다."),
("AI 추천","등록된 장소로 짠 일정은 승인 후에만 반영합니다.")]):
    yy=187+i*74
    rule(455,yy,914,yy)
    box(455,yy+14,76,38,label,17,teal,True)
    box(535,yy+14,383,38,text,16)

# 03
start("02  추진 계획","2주간의 개발 일정과 풀스택 개발자 두 명의 역할 분담")
for i,(date,head,body) in enumerate([
("12.08 ~ 10","기획과 설계","정책과 요구사항\n화면 설계"),
("12.10 ~ 11","M1  명세 확정","ERD v1.2와 API 61개\nSTOMP와 오류 코드"),
("12.11 ~ 14","M2  기본 기능","인증과 장소 수집\n여행방과 초대"),
("12.14 ~ 18","M3  기능 연동","피드와 실시간 채팅\n공동 일정과 AI"),
("12.19 ~ 23","M4  검증과 배포","TC-01~53 검증\nAWS EC2 배포")]):
    xx=46+175*i
    c=teal if i==1 else ink
    box(xx,128,163,27,date,15,c,True)
    rule(xx,170,xx+166,170,teal if i==1 else "A9C7C2",4 if i==1 else 2)
    box(xx,182,163,31,head,17,c,True)
    box(xx,222,166,53,body,15.5,dim)
for i,(name,count,content) in enumerate([("양유진","API 20개","UI 설계, 여행방과 초대, STOMP 채팅, 장소 공유, 공동 일정과 낙관적 락, AI 일정 적용"),("배형준","API 41개","인증과 프로필, 공지, TourAPI 장소 수집, 피드와 이미지, 초기 AI 콘텐츠, AI 일정 생성")]):
    yy=322+i*77
    rule(46,yy,914,yy)
    box(46,yy+16,84,35,name,19,ink,True)
    box(139,yy+16,105,35,count,16,teal,True)
    box(247,yy+16,666,35,content,16)

# 04
start("03  시장 분석","여행 앱과 메신저에서 동행과 함께 할 수 있는 일")
comparison=[
["비교 항목","인스타·카톡\n지도 조합","트리플 / NOL","마이리얼트립","Wanderlog","TRIP Thread"],
["사진과 장소 연결","재검색","가이드 중심","상품 중심","수동 링크","사진별 장소 ID"],
["여행방 전용 채팅","일상 대화 혼재","미지원","미지원","메모 중심","여행방별 실시간 채팅"],
["공유 장소 수집","수동 정리","미지원","미지원","미지원","중복 제거와 장소 보존"],
["공동 일정 편집","수동 취합","일부 지원","미지원","지원","버전 충돌 시 수정 차단"],
["AI 일정 추천","외부 챗봇","일부 지원","미지원","일부 지원","등록 장소 한정·승인제"]]
def compare(i,j):
    return (teal if not i and j==5 else ink if not i else mint if j==5 else paper,light if not i else teal if j==5 else ink,15 if j in [1,2,3] else 15.5,j in [0,5] or not i,left if j in [0,5] else center,sans)
grid(46,129,[156,120,115,117,117,243],[59]+[52]*5,comparison,"기획 당시 5개 대안 기능 비교",compare,6)
box(46,453,864,32,"기획 당시 팀이 주요 사용 흐름을 기준으로 비교한 결과로, 현재 서비스의 기능과 다를 수 있습니다.",14.5,dim)

# 05
start("04  개발 결과","서귀포 여행 서비스 구현과 AWS EC2 배포",extra="발표안의 879건은 1단계 승인 당시 집계한 테스트 구성 수입니다. 별도로 로컬 Surefire XML 81개에는 총 882건 중 744건 통과, MySQL 통합 테스트 138건 건너뜀으로 기록돼 있습니다. 전체 통과 수와 구분해 주세요.\nAI 일정 개선 성과는 아직 확정 전입니다. 평가가 끝나면 하단 배포 설명을 검증된 개선 전후 수치로 교체합니다.")
box(45,121,300,85,"61 / 61",55,teal,True)
box(47,209,294,32,"P0 REST API 구현",19,ink,True)
box(47,246,286,30,"실시간 채팅은 WebSocket과 STOMP",14.5,dim)
rule(47,294,317,294)
box(45,303,164,75,"879건",46,ink,True)
box(47,381,288,32,"백엔드 테스트 구성",18,ink,True)
box(211,324,127,45,"발표안 승인 당시",13.5,dim,True)
box(47,414,290,30,"단위·슬라이스 741건, DB 통합 138건",14,dim)
rule(343,134,343,440)
box(372,125,540,40,"서귀포 장소 460곳",24,ink,True)
box(372,171,540,32,"TourAPI 515건에서 필수 항목과 좌표를 확인해 선별했습니다.",16,dim)
def dist(i,j):
    return ([teal,"25645F","B2E4DC"][j],light if j!=2 else ink,15.5,True,center,sans)
grid(373,218,[279.9,176.4,84.7],[46],[["관광지 238","음식점 150","카페 72"]],"서귀포 장소 구성 (너비는 장소 수에 비례)",dist,1)
for i,(title,detail) in enumerate([("초기 콘텐츠","AI 피드 20건과 장소 요약 30건을 미리 생성"),("데이터베이스","7개 도메인, MySQL 테이블 19개"),("자동 검증","프론트엔드 테스트 파일 28개, GitHub Actions CI")]):
    yy=282+i*52
    box(373,yy,111,40,title,16,teal,True)
    box(494,yy,420,40,detail,16)
rule(46,452,914,452)
box(46,456,868,36,"배포 후 서비스 상태를 확인하고, 문제가 생기면 직전 버전으로 자동 복구합니다.",16,teal,True,name="배포 검증 (AI 일정 개선 지표 교체 영역)")

# 06
start("05  개발 환경과 시스템 구조  (1/2)","AWS EC2 한 대에서 서비스를 운영하고 배포를 자동화했습니다",True)
for i,(head,info) in enumerate([
("프론트엔드","Vue 3.5, Pinia 4, Vite 8\nTailwind CSS 4, 카카오맵"),
("백엔드","Java 21, Spring Boot 4.2\nMyBatis 4.1, JWT, STOMP"),
("AI와 데이터","Spring AI 2.0.2, gpt-6-luna\nTourAPI, MySQL 8")]):
    yy=118+97*i
    box(46,yy,248,28,head,16,sea,True)
    box(46,yy+29,248,53,info,16,light)
    rule(46,yy+88,295,yy+88)
qr(46,416,72)
box(130,420,171,28,"실서비스 접속",14,sea,True)
link(130,451,178,13)
diagram(6,311,112,603,381)

# 07
start("05  개발 환경과 시스템 구조  (2/2)","여행방과 채팅, 공동 일정의 핵심 테이블",extra="ERD의 7개 도메인은 회원·인증·공지(4), 장소(3), 피드(3), 여행방·초대(3), 채팅(2), 공동 일정(1), AI 일정(3)입니다. 이 장은 19개 중 협업을 설명하는 5개 테이블과 주요 필드만 보여 줍니다. 10장의 채팅 참여 시점은 trip_members.joined_after_message_id로 구분합니다.")
erd=(P.parent/"database/erd_v1.2.svg").read_text("utf-8")
dbml=(P.parent/"database/schema.dbml").read_text("utf-8")
for constraint in ("chat_message_places.(trip_id, message_id) > chat_messages.(trip_id, id)",
                   "chat_message_places.place_id > places.id",
                   "(trip_id, invitee_user_id, pending_guard) [unique"):
    assert constraint in dbml
def entity(x,y,w,name,fields,root=False):
    assert f">{name}<" in erd
    def key(i,j):
        return ((teal if root else ink) if not i else mint if root else "FFFFFF",light if not i else ink,15 if not i else 14.5,not i,left,"Consolas")
    grid(x,y,[w],[31,47+20*(fields.count("\n")-1)],[[name],[fields]],"ERD "+name,key,8)
entity(46,211,168,"trips","PK  id\nplanning_version",True)
entity(258,112,270,"trip_plan_places","FK trip_id    FK place_id\nday_number")
entity(258,201,270,"trip_invitations","FK trip_id\nFK invitee_user_id\npending_guard")
entity(258,310,270,"chat_messages","PK id    FK trip_id\nUK (trip_id, id)")
entity(258,408,270,"chat_message_places","FK (trip_id, message_id)\nFK place_id → places.id")
rule(214,250,236,250,teal,1.7)
rule(236,151,236,349,teal,1.7)
for yy,table in zip((151,250,349),("trip_plan_places","trip_invitations","chat_messages")):
    rule(236,yy,258,yy,teal,1.7).name="trips 1:N "+table
rule(393,388,393,408,teal,2.3).name="chat_messages 1:N chat_message_places (복합 FK)"
box(46,323,183,96,"전체 7개 도메인의\n19개 테이블 중 협업에\n쓰는 5개를 표시했습니다.",15,dim)
for i,(head,detail) in enumerate([
("여행방마다 채팅과 일정이 하나씩","trips에서 공동 일정 버전을 관리합니다."),
("한 장소는 한 번만 등록","UNIQUE(trip_id, place_id)로 후보지와\n날짜별 일정 사이의 중복을 막습니다."),
("같은 방에서 한 사람당 대기 중인 초대 1건","여행방, 초대 대상, pending_guard에\n복합 UNIQUE 제약을 둡니다."),
("원글이 사라져도 장소는 보존","공유 당시 장소를 따로 저장해 원글이\n삭제돼도 모아보기에서 볼 수 있습니다.")]):
    yy=114+i*96
    box(549,yy,365,31,head,17.5,teal,True)
    box(549,yy+32,365,51,detail,16)
    if i<3:rule(549,yy+88,914,yy+88)

# 08
start("06  화면 흐름도 및 시연  (1/2)","장소 발견부터 여행 기록까지, 22개 화면을 잇는 여섯 단계")
diagram(8,46,110,868,336.35)
box(46,452,210,36,"모바일 하단 탭 5개",16,teal,True)
box(258,452,335,36,"피드, 탐색, 내 여행, 채팅, 마이",16)
box(596,452,318,36,"데스크톱에서는 왼쪽 메뉴로 전환",16,dim,False,right,margin=6)

# 09
start("06  화면 흐름도 및 시연  (2/2)","민지와 도현의 서귀포 2박 3일 여행 준비",True,extra="왼쪽 ‘시연 영상 교체 영역’에 1920×1080 MP4를 삽입하고 재생 방식을 확인합니다. 02:41은 동시 수정 충돌, 04:20은 여행 기록 장면입니다.")
frame=box(46,129,608,342,"서귀포 2박 3일\n실서비스 시연 영상  05:00",27,light,True,center,name="시연 영상 교체 영역 (16:9 MP4, 1920×1080)",bg="193638")
frame.line.color.rgb=color("4B7976")
frame.line.width=Pt(1.5)
for i,(stamp,t) in enumerate([("00:00","피드에서 장소 발견"),("00:45","여행방 초대와 수락"),("01:20","채팅에서 장소 공유"),("02:10","공동 일정 편집"),("02:41","동시 수정 충돌 409"),("03:05","AI 일정 추천"),("04:08","승인 후 적용"),("04:20","사진과 장소 기록")]):
    yy=118+33*i
    box(674,yy,63,31,stamp,15.5,warm if i==4 else sea,True,face=mono)
    box(740,yy,177,31,t,16,warm if i==4 else light,i==4)
rule(674,393,914,393)
qr(670,409,70)
box(748,411,166,26,"실서비스 접속",14,sea,True)
link(748,440,166,12.25)

# 10
start("07  적용 패턴과 핵심 알고리즘  (1/2)","공동 일정의 버전이 다르면 HTTP 409로 덮어쓰기를 막습니다")
diagram(10,46,116,555,369)
for i,(head,t) in enumerate([
("기간을 줄여도 후보지는 보존","없어진 날짜의 장소는 후보지로\n되돌립니다. 한 장소는 일정에\n한 번만 등록할 수 있습니다."),
("같은 방에서 한 사람당 대기 초대 1건","여행방, 초대 대상, pending_guard를\n복합 UNIQUE로 묶어 중복을 막고\n거절 후에는 재초대를 허용합니다."),
("참여 이후의 메시지만 공개","메시지 ID로 참여 시점을 구분하고,\n마지막 멤버의 이탈과 초대 수락이\n겹치면 이탈을 먼저 처리합니다.")]):
    yy=118+i*126
    box(623,yy,294,30,head,17,teal,True)
    box(623,yy+33,294,73,t,15.5)
    if i<2: rule(623,yy+114,914,yy+114)

# 11
start("07  적용 패턴과 핵심 알고리즘  (2/2)","Spring AI 추천 일정은 사용자가 승인한 뒤에만 적용합니다",True,extra="AI 일정 개선 성과는 아직 확정 전입니다. 평가가 끝나면 오른쪽 검증 설명을 개선 전후 지표와 변경 구조로 교체하고 대본의 마지막 괄호를 수정합니다.")
diagram(11,46,110,868,260.4)
box(46,381,512,31,"gpt-6-luna 호출 시 HTTP 400 오류 해결",17.5,sea,True)
box(46,416,530,65,'필수 도구 호출과 추론 옵션이 충돌해 도구를 호출할 때만\nreasoningEffort("none")을 지정했습니다.',16)
box(589,381,325,31,"등록 장소 검증",17.5,sea,True,name="검증 제목 (AI 일정 개선 지표 교체 영역)")
box(589,416,325,65,"등록하지 않은 장소가 포함되면\n추천안을 저장하지 않습니다.",16,name="검증 효과 (AI 일정 개선 지표 교체 영역)")

# 12
start("08  기대 효과","여행 준비 시간을 줄이는 기능과 전국 확장 계획")
box(46,126,362,44,"여행 준비가 편해지는 이유",21,teal,True)
box(470,126,444,44,"향후 개발 계획",21,teal,True)
for i,(head,detail,rhead,rbody) in enumerate([
("장소를 다시 찾는 시간 단축","사진에서 지도와 AI 요약을 바로 보고\n일정에 담을 수 있습니다.","지역 데이터 확대","서귀포에서 제주 전역, 전국 17개 시도로\nTourAPI 데이터 수집 범위를 넓힙니다."),
("한 사람에게 몰리던 정리 부담 분산","공유 장소를 중복 없이 모아 두고\n동행과 함께 방문 순서를 정합니다.","배포 환경 개선","HTTPS와 WSS를 적용하고 이미지와 DB를\n각각 S3와 RDS로 분리합니다."),
("원하는 AI 추천안만 선택","직접 고른 장소로 만든 추천안을 검토한 뒤\n원하는 일정만 적용합니다.","협업과 이동 경로 개선","공동 일정 변경을 실시간으로 알리고\n교통 API로 실제 이동 시간을 반영합니다.")]):
    yy=181+i*105
    rule(46,yy,418,yy)
    rule(470,yy,914,yy)
    box(46,yy+6,376,32,head,17.5,ink,True)
    box(46,yy+40,386,52,detail,16,dim)
    box(470,yy+4,48,45,f"0{i+1}",22,teal,True)
    box(522,yy+6,392,32,rhead,17.5,ink,True)
    box(522,yy+40,392,52,rbody,16,dim)

# 13
start("09  개발 후기","두 사람이 직접 부딪힌 문제와 배운 점",extra="두 사람의 회고는 초안입니다. 양유진과 배형준이 각자 발표 전 문장과 어조를 확인합니다.")
for i,(who,role,quote,detail) in enumerate([
("양유진","여행방, 실시간 채팅, 공동 일정, UI 설계","“둘이 동시에 수정할 때도\n먼저 저장한 일정은 지켜야 했어요.”","같은 일정을 동시에 고치거나 마지막 멤버가\n나가는 상황을 MySQL 통합 테스트로 재현했습니다.\n화면에서 놓칠 수 있는 충돌을 서버의 버전 검사와\nDB 제약으로 막을 수 있었습니다."),
("배형준","인증, 장소 데이터, 피드, AI 일정 생성","“AI가 답을 줘도 그 일정을\n바로 저장할 수는 없었어요.”","등록된 장소와 방문 순서를 서버에서 검증하고,\n외부 모델 호출은 DB 트랜잭션에서 분리했습니다.\nHTTP 400 오류를 해결하며 도구 호출 단계마다\n모델 설정을 점검하는 법도 배웠습니다.")]):
    xx=46+i*451
    rule(xx,143,xx+417,143,teal if not i else ink,3)
    box(xx,155,417,47,who,24,ink,True)
    box(xx,204,417,30,role,15.5,teal,True)
    box(xx,251,417,86,quote,21,ink,True,name=who+" 회고 초안")
    box(xx,358,417,107,detail,16,dim)

# 14
start("10  AI 사용 보고서  (1/2)","AI 일정은 요청할 때 만들고 장소 요약과 피드는 미리 생성합니다")
def ai(i,j):
    return (ink if not i else mint if not j else paper,light if not i else teal if not j else ink,16,not i or not j,left,sans)
grid(46,128,[160,338,370],[46,105,99,99],[
["적용 영역","생성 시점과 호출 비용 관리","검증과 예외 처리"],
["AI 추천 일정","Spring AI로 등록 장소만 조회합니다.\n방마다 한 번에 1건, 회원별 분당 5회와\n하루 20회로 제한합니다.","멤버십을 확인하고 민감정보를 가립니다.\n장소와 방문 순서를 검증한 뒤 사용자가\n승인한 일정만 적용합니다."],
["장소 요약 30건","TourAPI 정보로 요약을 미리 만들어\nDB에 저장합니다. 상세 화면을 열 때는\n모델을 호출하지 않습니다.","추측과 체험담 표현을 걸러냅니다.\n요약이 없어도 기본 장소 정보는\n그대로 보여 줍니다."],
["초기 피드 20건","단일 장소 15건과 반경 5km 코스 5건을\n미리 만들어 첫 화면에 보여 줍니다.","‘AI 생성’ 표시를 붙이고 직접 다녀온\n후기처럼 보이는 표현을 걸러냅니다."]],"서비스 AI 기능별 비용 관리와 검증",ai,10)

# 15
start("10  AI 사용 보고서  (2/2)","AI와 함께 개발할 때 명세와 코드를 검토한 과정",True)
for i,(t,body) in enumerate([
("개발 범위 확정","요구사항과 제외 범위, DB와 API 명세를 먼저 정했습니다."),
("AI로 명세 검토","명세 간 모순과 빠진 예외, 모호한 표현을 점검했습니다."),
("도메인별 병렬 개발","AGENTS.md에 서버와 클라이언트의 구현 규칙을 담았습니다."),
("코드와 실행 결과 검증","CodeRabbit 리뷰와 GitHub Actions CI를 거친 뒤\n팀원이 코드를 교차 검토하고 DB와 브라우저에서 확인했습니다.")]):
    yy=119+i*88
    box(46,yy,44,37,f"0{i+1}",19,sea,True)
    box(96,yy,503,37,t,18,light,True)
    box(96,yy+37,510,47 if i==3 else 34,body,15.5,faint)
    if i<3:rule(46,yy+78,596,yy+78)
rule(622,127,622,478)
box(644,129,270,74,"Q&A",45,sea,True,center)
box(644,206,270,44,"감사합니다",22,light,True,center)
qr(722,276,115)
box(644,397,270,29,"TRIP Thread 체험하기",15,sea,True,center)
link(644,428,270,15,center)

assert len(deck.slides)==15
deck.save(dest)
saved=Presentation(dest)
assert saved.slide_width==Pt(960) and saved.slide_height==Pt(540)
assert saved._element.sldSz.get("type")=="screen16x9"
for i,slide in enumerate(saved.slides,1):
    assert script[i-1] in slide.notes_slide.notes_text_frame.text
    if i in (1,6,9,15):
        assert any(z.name=="실서비스 QR" for z in slide.shapes)
        assert any(z.has_text_frame and z.text==url for z in slide.shapes)
    for z in slide.shapes:
        assert min(z.left,z.top)>=0 and z.left+z.width<=Pt(960)+5 and z.top+z.height<=Pt(540)+5
    for a,b in combinations(slide.shapes,2):
        dx=min(a.left+a.width,b.left+b.width)-max(a.left,b.left)
        dy=min(a.top+a.height,b.top+b.height)-max(a.top,b.top)
        if min(dx,dy)>Pt(.25): warnings.append(["overlap",i,a.name,b.name,dx/12700,dy/12700])
with ZipFile(dest) as archive:
    assert archive.testzip() is None
    for name in svg_sources:
        assert archive.read("ppt/media/"+name)==(A/name).read_bytes()
    for i,name in zip((6,8,10,11),used):
        pic=next(z for z in saved.slides[i-1].shapes if z.name==Path(name).stem)
        assert pic.image.blob==(A/name).read_bytes()
    for file in archive.namelist():
        if file.endswith(('.xml','.rels','.svg')): ET.fromstring(archive.read(file))
    if "--font-test" in sys.argv:
        with ZipFile(B/"fallback-test.pptx","w",compression=8) as alternate:
            for file in archive.namelist():
                raw=archive.read(file)
                if re.fullmatch(r"ppt/slides/slide\d+\.xml",file):
                    raw=raw.replace(b'typeface="Noto Sans KR"',b'typeface="Malgun Gothic"')
                    raw=raw.replace(b'typeface="Cascadia Mono"',b'typeface="Consolas"')
                alternate.writestr(file,raw)
print(dest,used)
print("Warnings",len(warnings))
for warn in warnings: print(warn)
(B/"builder_check.json").write_text(json.dumps(dict(warnings=warnings,diagrams=used,svg_sources=svg_sources,
    slide_size=dict(saved._element.sldSz.attrib),
    verified_scripts=len(script)),ensure_ascii=False,indent=2),"utf-8")
