/* @material/material-color-utilities v0.3.0, Apache-2.0. See MATERIAL-COLOR-LICENSE.txt. */
var LN_MATERIAL=(()=>{var gt=Object.defineProperty;var Ht=Object.getOwnPropertyDescriptor;var Vt=Object.getOwnPropertyNames;var Et=Object.prototype.hasOwnProperty;var Nt=(t,e)=>{for(var r in e)gt(t,r,{get:e[r],enumerable:!0})},_t=(t,e,r,n)=>{if(e&&typeof e=="object"||typeof e=="function")for(let o of Vt(e))!Et.call(t,o)&&o!==r&&gt(t,o,{get:()=>e[o],enumerable:!(n=Ht(e,o))||n.enumerable});return t};var Ut=t=>_t(gt({},"__esModule",{value:!0}),t);var Jt={};Nt(Jt,{Hct:()=>I,SchemeTonalSpot:()=>ut,argbFromHex:()=>Lt,hexFromArgb:()=>St});/**
 * @license
 * Copyright 2021 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */function B(t){return t<0?-1:t===0?0:1}function J(t,e,r){return(1-r)*t+r*e}function xt(t,e,r){return r<t?t:r>e?e:r}function Z(t,e,r){return r<t?t:r>e?e:r}function X(t){return t=t%360,t<0&&(t=t+360),t}function et(t,e){let r=t[0]*e[0][0]+t[1]*e[0][1]+t[2]*e[0][2],n=t[0]*e[1][0]+t[1]*e[1][1]+t[2]*e[1][2],o=t[0]*e[2][0]+t[1]*e[2][1]+t[2]*e[2][2];return[r,n,o]}/**
 * @license
 * Copyright 2021 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */var vt=[[.41233895,.35762064,.18051042],[.2126,.7152,.0722],[.01932141,.11916382,.95034478]],qt=[[3.2413774792388685,-1.5376652402851851,-.49885366846268053],[-.9691452513005321,1.8758853451067872,.04156585616912061],[.05562093689691305,-.20395524564742123,1.0571799111220335]],Yt=[95.047,100,108.883];function dt(t,e,r){return(255<<24|(t&255)<<16|(e&255)<<8|r&255)>>>0}function pt(t){let e=$(t[0]),r=$(t[1]),n=$(t[2]);return dt(e,r,n)}function bt(t){return t>>16&255}function yt(t){return t>>8&255}function Pt(t){return t&255}function Ft(t,e,r){let n=qt,o=n[0][0]*t+n[0][1]*e+n[0][2]*r,i=n[1][0]*t+n[1][1]*e+n[1][2]*r,s=n[2][0]*t+n[2][1]*e+n[2][2]*r,c=$(o),u=$(i),m=$(s);return dt(c,u,m)}function Gt(t){let e=W(bt(t)),r=W(yt(t)),n=W(Pt(t));return et([e,r,n],vt)}function wt(t){let e=V(t),r=$(e);return dt(r,r,r)}function kt(t){let e=Gt(t)[1];return 116*It(e/100)-16}function V(t){return 100*jt((t+16)/116)}function rt(t){return It(t/100)*116-16}function W(t){let e=t/255;return e<=.040449936?e/12.92*100:Math.pow((e+.055)/1.055,2.4)*100}function $(t){let e=t/100,r=0;return e<=.0031308?r=e*12.92:r=1.055*Math.pow(e,1/2.4)-.055,xt(0,255,Math.round(r*255))}function Tt(){return Yt}function It(t){let e=.008856451679035631,r=24389/27;return t>e?Math.pow(t,1/3):(r*t+16)/116}function jt(t){let e=.008856451679035631,r=24389/27,n=t*t*t;return n>e?n:(116*t-16)/r}/**
 * @license
 * Copyright 2021 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */var z=class t{static make(e=Tt(),r=200/Math.PI*V(50)/100,n=50,o=2,i=!1){let s=e,c=s[0]*.401288+s[1]*.650173+s[2]*-.051461,u=s[0]*-.250268+s[1]*1.204414+s[2]*.045854,m=s[0]*-.002079+s[1]*.048952+s[2]*.953127,h=.8+o/10,g=h>=.9?J(.59,.69,(h-.9)*10):J(.525,.59,(h-.8)*10),d=i?1:h*(1-1/3.6*Math.exp((-r-42)/92));d=d>1?1:d<0?0:d;let k=h,y=[d*(100/c)+1-d,d*(100/u)+1-d,d*(100/m)+1-d],p=1/(5*r+1),M=p*p*p*p,F=1-M,C=M*r+.1*F*F*Math.cbrt(5*r),P=V(n)/e[1],R=1.48+Math.sqrt(P),b=.725/Math.pow(P,.2),T=b,D=[Math.pow(C*y[0]*c/100,.42),Math.pow(C*y[1]*u/100,.42),Math.pow(C*y[2]*m/100,.42)],w=[400*D[0]/(D[0]+27.13),400*D[1]/(D[1]+27.13),400*D[2]/(D[2]+27.13)],S=(2*w[0]+w[1]+.05*w[2])*b;return new t(P,S,b,T,g,k,y,C,Math.pow(C,.25),R)}constructor(e,r,n,o,i,s,c,u,m,h){this.n=e,this.aw=r,this.nbb=n,this.ncb=o,this.c=i,this.nc=s,this.rgbD=c,this.fl=u,this.fLRoot=m,this.z=h}};z.DEFAULT=z.make();/**
 * @license
 * Copyright 2021 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */var q=class t{constructor(e,r,n,o,i,s,c,u,m){this.hue=e,this.chroma=r,this.j=n,this.q=o,this.m=i,this.s=s,this.jstar=c,this.astar=u,this.bstar=m}distance(e){let r=this.jstar-e.jstar,n=this.astar-e.astar,o=this.bstar-e.bstar,i=Math.sqrt(r*r+n*n+o*o);return 1.41*Math.pow(i,.63)}static fromInt(e){return t.fromIntInViewingConditions(e,z.DEFAULT)}static fromIntInViewingConditions(e,r){let n=(e&16711680)>>16,o=(e&65280)>>8,i=e&255,s=W(n),c=W(o),u=W(i),m=.41233895*s+.35762064*c+.18051042*u,h=.2126*s+.7152*c+.0722*u,g=.01932141*s+.11916382*c+.95034478*u,d=.401288*m+.650173*h-.051461*g,k=-.250268*m+1.204414*h+.045854*g,y=-.002079*m+.048952*h+.953127*g,p=r.rgbD[0]*d,M=r.rgbD[1]*k,F=r.rgbD[2]*y,C=Math.pow(r.fl*Math.abs(p)/100,.42),P=Math.pow(r.fl*Math.abs(M)/100,.42),R=Math.pow(r.fl*Math.abs(F)/100,.42),b=B(p)*400*C/(C+27.13),T=B(M)*400*P/(P+27.13),D=B(F)*400*R/(R+27.13),w=(11*b+-12*T+D)/11,S=(b+T-2*D)/9,x=(20*b+20*T+21*D)/20,U=(40*b+20*T+D)/20,N=Math.atan2(S,w)*180/Math.PI,H=N<0?N+360:N>=360?N-360:N,at=H*Math.PI/180,nt=U*r.nbb,j=100*Math.pow(nt/r.aw,r.c*r.z),ot=4/r.c*Math.sqrt(j/100)*(r.aw+4)*r.fLRoot,lt=H<20.14?H+360:H,ht=.25*(Math.cos(lt*Math.PI/180+2)+3.8),ft=5e4/13*ht*r.nc*r.ncb*Math.sqrt(w*w+S*S)/(x+.305),st=Math.pow(ft,.9)*Math.pow(1.64-Math.pow(.29,r.n),.73),Dt=st*Math.sqrt(j/100),Ct=Dt*r.fLRoot,Bt=50*Math.sqrt(st*r.c/(r.aw+4)),Rt=(1+100*.007)*j/(1+.007*j),At=1/.0228*Math.log(1+.0228*Ct),Ot=At*Math.cos(at),zt=At*Math.sin(at);return new t(H,Dt,j,ot,Ct,Bt,Rt,Ot,zt)}static fromJch(e,r,n){return t.fromJchInViewingConditions(e,r,n,z.DEFAULT)}static fromJchInViewingConditions(e,r,n,o){let i=4/o.c*Math.sqrt(e/100)*(o.aw+4)*o.fLRoot,s=r*o.fLRoot,c=r/Math.sqrt(e/100),u=50*Math.sqrt(c*o.c/(o.aw+4)),m=n*Math.PI/180,h=(1+100*.007)*e/(1+.007*e),g=1/.0228*Math.log(1+.0228*s),d=g*Math.cos(m),k=g*Math.sin(m);return new t(n,r,e,i,s,u,h,d,k)}static fromUcs(e,r,n){return t.fromUcsInViewingConditions(e,r,n,z.DEFAULT)}static fromUcsInViewingConditions(e,r,n,o){let i=r,s=n,c=Math.sqrt(i*i+s*s),m=(Math.exp(c*.0228)-1)/.0228/o.fLRoot,h=Math.atan2(s,i)*(180/Math.PI);h<0&&(h+=360);let g=e/(1-(e-100)*.007);return t.fromJchInViewingConditions(g,m,h,o)}toInt(){return this.viewed(z.DEFAULT)}viewed(e){let r=this.chroma===0||this.j===0?0:this.chroma/Math.sqrt(this.j/100),n=Math.pow(r/Math.pow(1.64-Math.pow(.29,e.n),.73),1/.9),o=this.hue*Math.PI/180,i=.25*(Math.cos(o+2)+3.8),s=e.aw*Math.pow(this.j/100,1/e.c/e.z),c=i*(5e4/13)*e.nc*e.ncb,u=s/e.nbb,m=Math.sin(o),h=Math.cos(o),g=23*(u+.305)*n/(23*c+11*n*h+108*n*m),d=g*h,k=g*m,y=(460*u+451*d+288*k)/1403,p=(460*u-891*d-261*k)/1403,M=(460*u-220*d-6300*k)/1403,F=Math.max(0,27.13*Math.abs(y)/(400-Math.abs(y))),C=B(y)*(100/e.fl)*Math.pow(F,1/.42),P=Math.max(0,27.13*Math.abs(p)/(400-Math.abs(p))),R=B(p)*(100/e.fl)*Math.pow(P,1/.42),b=Math.max(0,27.13*Math.abs(M)/(400-Math.abs(M))),T=B(M)*(100/e.fl)*Math.pow(b,1/.42),D=C/e.rgbD[0],w=R/e.rgbD[1],S=T/e.rgbD[2],x=1.86206786*D-1.01125463*w+.14918677*S,U=.38752654*D+.62144744*w-.00897398*S,G=-.0158415*D-.03412294*w+1.04996444*S;return Ft(x,U,G)}static fromXyzInViewingConditions(e,r,n,o){let i=.401288*e+.650173*r-.051461*n,s=-.250268*e+1.204414*r+.045854*n,c=-.002079*e+.048952*r+.953127*n,u=o.rgbD[0]*i,m=o.rgbD[1]*s,h=o.rgbD[2]*c,g=Math.pow(o.fl*Math.abs(u)/100,.42),d=Math.pow(o.fl*Math.abs(m)/100,.42),k=Math.pow(o.fl*Math.abs(h)/100,.42),y=B(u)*400*g/(g+27.13),p=B(m)*400*d/(d+27.13),M=B(h)*400*k/(k+27.13),F=(11*y+-12*p+M)/11,C=(y+p-2*M)/9,P=(20*y+20*p+21*M)/20,R=(40*y+20*p+M)/20,T=Math.atan2(C,F)*180/Math.PI,D=T<0?T+360:T>=360?T-360:T,w=D*Math.PI/180,S=R*o.nbb,x=100*Math.pow(S/o.aw,o.c*o.z),U=4/o.c*Math.sqrt(x/100)*(o.aw+4)*o.fLRoot,G=D<20.14?D+360:D,N=1/4*(Math.cos(G*Math.PI/180+2)+3.8),at=5e4/13*N*o.nc*o.ncb*Math.sqrt(F*F+C*C)/(P+.305),nt=Math.pow(at,.9)*Math.pow(1.64-Math.pow(.29,o.n),.73),j=nt*Math.sqrt(x/100),ot=j*o.fLRoot,lt=50*Math.sqrt(nt*o.c/(o.aw+4)),ht=(1+100*.007)*x/(1+.007*x),mt=Math.log(1+.0228*ot)/.0228,ft=mt*Math.cos(w),st=mt*Math.sin(w);return new t(D,j,x,U,ot,lt,ht,ft,st)}xyzInViewingConditions(e){let r=this.chroma===0||this.j===0?0:this.chroma/Math.sqrt(this.j/100),n=Math.pow(r/Math.pow(1.64-Math.pow(.29,e.n),.73),1/.9),o=this.hue*Math.PI/180,i=.25*(Math.cos(o+2)+3.8),s=e.aw*Math.pow(this.j/100,1/e.c/e.z),c=i*(5e4/13)*e.nc*e.ncb,u=s/e.nbb,m=Math.sin(o),h=Math.cos(o),g=23*(u+.305)*n/(23*c+11*n*h+108*n*m),d=g*h,k=g*m,y=(460*u+451*d+288*k)/1403,p=(460*u-891*d-261*k)/1403,M=(460*u-220*d-6300*k)/1403,F=Math.max(0,27.13*Math.abs(y)/(400-Math.abs(y))),C=B(y)*(100/e.fl)*Math.pow(F,1/.42),P=Math.max(0,27.13*Math.abs(p)/(400-Math.abs(p))),R=B(p)*(100/e.fl)*Math.pow(P,1/.42),b=Math.max(0,27.13*Math.abs(M)/(400-Math.abs(M))),T=B(M)*(100/e.fl)*Math.pow(b,1/.42),D=C/e.rgbD[0],w=R/e.rgbD[1],S=T/e.rgbD[2],x=1.86206786*D-1.01125463*w+.14918677*S,U=.38752654*D+.62144744*w-.00897398*S,G=-.0158415*D-.03412294*w+1.04996444*S;return[x,U,G]}};/**
 * @license
 * Copyright 2021 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */var E=class t{static sanitizeRadians(e){return(e+Math.PI*8)%(Math.PI*2)}static trueDelinearized(e){let r=e/100,n=0;return r<=.0031308?n=r*12.92:n=1.055*Math.pow(r,1/2.4)-.055,n*255}static chromaticAdaptation(e){let r=Math.pow(Math.abs(e),.42);return B(e)*400*r/(r+27.13)}static hueOf(e){let r=et(e,t.SCALED_DISCOUNT_FROM_LINRGB),n=t.chromaticAdaptation(r[0]),o=t.chromaticAdaptation(r[1]),i=t.chromaticAdaptation(r[2]),s=(11*n+-12*o+i)/11,c=(n+o-2*i)/9;return Math.atan2(c,s)}static areInCyclicOrder(e,r,n){let o=t.sanitizeRadians(r-e),i=t.sanitizeRadians(n-e);return o<i}static intercept(e,r,n){return(r-e)/(n-e)}static lerpPoint(e,r,n){return[e[0]+(n[0]-e[0])*r,e[1]+(n[1]-e[1])*r,e[2]+(n[2]-e[2])*r]}static setCoordinate(e,r,n,o){let i=t.intercept(e[o],r,n[o]);return t.lerpPoint(e,i,n)}static isBounded(e){return 0<=e&&e<=100}static nthVertex(e,r){let n=t.Y_FROM_LINRGB[0],o=t.Y_FROM_LINRGB[1],i=t.Y_FROM_LINRGB[2],s=r%4<=1?0:100,c=r%2===0?0:100;if(r<4){let u=s,m=c,h=(e-u*o-m*i)/n;return t.isBounded(h)?[h,u,m]:[-1,-1,-1]}else if(r<8){let u=s,m=c,h=(e-m*n-u*i)/o;return t.isBounded(h)?[m,h,u]:[-1,-1,-1]}else{let u=s,m=c,h=(e-u*n-m*o)/i;return t.isBounded(h)?[u,m,h]:[-1,-1,-1]}}static bisectToSegment(e,r){let n=[-1,-1,-1],o=n,i=0,s=0,c=!1,u=!0;for(let m=0;m<12;m++){let h=t.nthVertex(e,m);if(h[0]<0)continue;let g=t.hueOf(h);if(!c){n=h,o=h,i=g,s=g,c=!0;continue}(u||t.areInCyclicOrder(i,g,s))&&(u=!1,t.areInCyclicOrder(i,r,g)?(o=h,s=g):(n=h,i=g))}return[n,o]}static midpoint(e,r){return[(e[0]+r[0])/2,(e[1]+r[1])/2,(e[2]+r[2])/2]}static criticalPlaneBelow(e){return Math.floor(e-.5)}static criticalPlaneAbove(e){return Math.ceil(e-.5)}static bisectToLimit(e,r){let n=t.bisectToSegment(e,r),o=n[0],i=t.hueOf(o),s=n[1];for(let c=0;c<3;c++)if(o[c]!==s[c]){let u=-1,m=255;o[c]<s[c]?(u=t.criticalPlaneBelow(t.trueDelinearized(o[c])),m=t.criticalPlaneAbove(t.trueDelinearized(s[c]))):(u=t.criticalPlaneAbove(t.trueDelinearized(o[c])),m=t.criticalPlaneBelow(t.trueDelinearized(s[c])));for(let h=0;h<8&&!(Math.abs(m-u)<=1);h++){let g=Math.floor((u+m)/2),d=t.CRITICAL_PLANES[g],k=t.setCoordinate(o,d,s,c),y=t.hueOf(k);t.areInCyclicOrder(i,r,y)?(s=k,m=g):(o=k,i=y,u=g)}}return t.midpoint(o,s)}static inverseChromaticAdaptation(e){let r=Math.abs(e),n=Math.max(0,27.13*r/(400-r));return B(e)*Math.pow(n,1/.42)}static findResultByJ(e,r,n){let o=Math.sqrt(n)*11,i=z.DEFAULT,s=1/Math.pow(1.64-Math.pow(.29,i.n),.73),u=.25*(Math.cos(e+2)+3.8)*(5e4/13)*i.nc*i.ncb,m=Math.sin(e),h=Math.cos(e);for(let g=0;g<5;g++){let d=o/100,k=r===0||o===0?0:r/Math.sqrt(d),y=Math.pow(k*s,1/.9),M=i.aw*Math.pow(d,1/i.c/i.z)/i.nbb,F=23*(M+.305)*y/(23*u+11*y*h+108*y*m),C=F*h,P=F*m,R=(460*M+451*C+288*P)/1403,b=(460*M-891*C-261*P)/1403,T=(460*M-220*C-6300*P)/1403,D=t.inverseChromaticAdaptation(R),w=t.inverseChromaticAdaptation(b),S=t.inverseChromaticAdaptation(T),x=et([D,w,S],t.LINRGB_FROM_SCALED_DISCOUNT);if(x[0]<0||x[1]<0||x[2]<0)return 0;let U=t.Y_FROM_LINRGB[0],G=t.Y_FROM_LINRGB[1],N=t.Y_FROM_LINRGB[2],H=U*x[0]+G*x[1]+N*x[2];if(H<=0)return 0;if(g===4||Math.abs(H-n)<.002)return x[0]>100.01||x[1]>100.01||x[2]>100.01?0:pt(x);o=o-(H-n)*o/(2*H)}return 0}static solveToInt(e,r,n){if(r<1e-4||n<1e-4||n>99.9999)return wt(n);e=X(e);let o=e/180*Math.PI,i=V(n),s=t.findResultByJ(o,r,i);if(s!==0)return s;let c=t.bisectToLimit(i,o);return pt(c)}static solveToCam(e,r,n){return q.fromInt(t.solveToInt(e,r,n))}};E.SCALED_DISCOUNT_FROM_LINRGB=[[.001200833568784504,.002389694492170889,.0002795742885861124],[.0005891086651375999,.0029785502573438758,.0003270666104008398],[.00010146692491640572,.0005364214359186694,.0032979401770712076]];E.LINRGB_FROM_SCALED_DISCOUNT=[[1373.2198709594231,-1100.4251190754821,-7.278681089101213],[-271.815969077903,559.6580465940733,-32.46047482791194],[1.9622899599665666,-57.173814538844006,308.7233197812385]];E.Y_FROM_LINRGB=[.2126,.7152,.0722];E.CRITICAL_PLANES=[.015176349177441876,.045529047532325624,.07588174588720938,.10623444424209313,.13658714259697685,.16693984095186062,.19729253930674434,.2276452376616281,.2579979360165119,.28835063437139563,.3188300904430532,.350925934958123,.3848314933096426,.42057480301049466,.458183274052838,.4976837250274023,.5391024159806381,.5824650784040898,.6277969426914107,.6751227633498623,.7244668422128921,.775853049866786,.829304845476233,.8848452951698498,.942497089126609,1.0022825574869039,1.0642236851973577,1.1283421258858297,1.1946592148522128,1.2631959812511864,1.3339731595349034,1.407011200216447,1.4823302800086415,1.5599503113873272,1.6398909516233677,1.7221716113234105,1.8068114625156377,1.8938294463134073,1.9832442801866852,2.075074464868551,2.1693382909216234,2.2660538449872063,2.36523901573795,2.4669114995532007,2.5710888059345764,2.6777882626779785,2.7870270208169257,2.898822059350997,3.0131901897720907,3.1301480604002863,3.2497121605402226,3.3718988244681087,3.4967242352587946,3.624204428461639,3.754355295633311,3.887192587735158,4.022731918402185,4.160988767090289,4.301978482107941,4.445716283538092,4.592217266055746,4.741496401646282,4.893568542229298,5.048448422192488,5.20615066083972,5.3666897647573375,5.5300801301023865,5.696336044816294,5.865471690767354,6.037501145825082,6.212438385869475,6.390297286737924,6.571091626112461,6.7548350853498045,6.941541251256611,7.131223617812143,7.323895587840543,7.5195704746346665,7.7182615035334345,7.919981813454504,8.124744458384042,8.332562408825165,8.543448553206703,8.757415699253682,8.974476575321063,9.194643831691977,9.417930041841839,9.644347703669503,9.873909240696694,10.106627003236781,10.342513269534024,10.58158024687427,10.8238400726681,11.069304815507364,11.317986476196008,11.569896988756009,11.825048221409341,12.083451977536606,12.345119996613247,12.610063955123938,12.878295467455942,13.149826086772048,13.42466730586372,13.702830557985108,13.984327217668513,14.269168601521828,14.55736596900856,14.848930523210871,15.143873411576273,15.44220572664832,15.743938506781891,16.04908273684337,16.35764934889634,16.66964922287304,16.985093187232053,17.30399201960269,17.62635644741625,17.95219714852476,18.281524751807332,18.614349837764564,18.95068293910138,19.290534541298456,19.633915083172692,19.98083495742689,20.331304511189067,20.685334046541502,21.042933821039977,21.404114048223256,21.76888489811322,22.137256497705877,22.50923893145328,22.884842241736916,23.264076429332462,23.6469514538663,24.033477234264016,24.42366364919083,24.817520537484558,25.21505769858089,25.61628489293138,26.021211842414342,26.429848230738664,26.842203703840827,27.258287870275353,27.678110301598522,28.10168053274597,28.529008062403893,28.96010235337422,29.39497283293396,29.83362889318845,30.276079891419332,30.722335150426627,31.172403958865512,31.62629557157785,32.08401920991837,32.54558406207592,33.010999283389665,33.4802739966603,33.953417292456834,34.430438229418264,34.911345834551085,35.39614910352207,35.88485700094671,36.37747846067349,36.87402238606382,37.37449765026789,37.87891309649659,38.38727753828926,38.89959975977785,39.41588851594697,39.93615253289054,40.460400508064545,40.98864111053629,41.520882981230194,42.05713473317016,42.597404951718396,43.141702194811224,43.6900349931913,44.24241185063697,44.798841244188324,45.35933162437017,45.92389141541209,46.49252901546552,47.065252796817916,47.64207110610409,48.22299226451468,48.808024568002054,49.3971762874833,49.9904556690408,50.587870934119984,51.189430279724725,51.79514187861014,52.40501387947288,53.0190544071392,53.637271562750364,54.259673423945976,54.88626804504493,55.517063457223934,56.15206766869424,56.79128866487574,57.43473440856916,58.08241284012621,58.734331877617365,59.39049941699807,60.05092333227251,60.715611475655585,61.38457167773311,62.057811747619894,62.7353394731159,63.417162620860914,64.10328893648692,64.79372614476921,65.48848194977529,66.18756403501224,66.89098006357258,67.59873767827808,68.31084450182222,69.02730813691093,69.74813616640164,70.47333615344107,71.20291564160104,71.93688215501312,72.67524319850172,73.41800625771542,74.16517879925733,74.9167682708136,75.67278210128072,76.43322770089146,77.1981124613393,77.96744375590167,78.74122893956174,79.51947534912904,80.30219030335869,81.08938110306934,81.88105503125999,82.67721935322541,83.4778813166706,84.28304815182372,85.09272707154808,85.90692527145302,86.72564993000343,87.54890820862819,88.3767072518277,89.2090541872801,90.04595612594655,90.88742016217518,91.73345337380438,92.58406282226491,93.43925555268066,94.29903859396902,95.16341895893969,96.03240364439274,96.9059996312159,97.78421388448044,98.6670533535366,99.55452497210776];/**
 * @license
 * Copyright 2021 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */var I=class t{static from(e,r,n){return new t(E.solveToInt(e,r,n))}static fromInt(e){return new t(e)}toInt(){return this.argb}get hue(){return this.internalHue}set hue(e){this.setInternalState(E.solveToInt(e,this.internalChroma,this.internalTone))}get chroma(){return this.internalChroma}set chroma(e){this.setInternalState(E.solveToInt(this.internalHue,e,this.internalTone))}get tone(){return this.internalTone}set tone(e){this.setInternalState(E.solveToInt(this.internalHue,this.internalChroma,e))}constructor(e){this.argb=e;let r=q.fromInt(e);this.internalHue=r.hue,this.internalChroma=r.chroma,this.internalTone=kt(e),this.argb=e}setInternalState(e){let r=q.fromInt(e);this.internalHue=r.hue,this.internalChroma=r.chroma,this.internalTone=kt(e),this.argb=e}inViewingConditions(e){let n=q.fromInt(this.toInt()).xyzInViewingConditions(e),o=q.fromXyzInViewingConditions(n[0],n[1],n[2],z.make());return t.from(o.hue,o.chroma,rt(n[1]))}};/**
 * @license
 * Copyright 2021 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */var _=class t{static fromInt(e){let r=I.fromInt(e);return t.fromHct(r)}static fromHct(e){return new t(e.hue,e.chroma,e)}static fromHueAndChroma(e,r){let n=new Mt(e,r).create();return new t(e,r,n)}constructor(e,r,n){this.hue=e,this.chroma=r,this.keyColor=n,this.cache=new Map}tone(e){let r=this.cache.get(e);return r===void 0&&(r=I.from(this.hue,this.chroma,e).toInt(),this.cache.set(e,r)),r}getHct(e){return I.fromInt(this.tone(e))}},Mt=class{constructor(e,r){this.hue=e,this.requestedChroma=r,this.chromaCache=new Map,this.maxChromaValue=200}create(){let o=0,i=100;for(;o<i;){let s=Math.floor((o+i)/2),c=this.maxChroma(s)<this.maxChroma(s+1);if(this.maxChroma(s)>=this.requestedChroma-.01)if(Math.abs(o-50)<Math.abs(i-50))i=s;else{if(o===s)return I.from(this.hue,this.requestedChroma,o);o=s}else c?o=s+1:i=s}return I.from(this.hue,this.requestedChroma,o)}maxChroma(e){if(this.chromaCache.has(e))return this.chromaCache.get(e);let r=I.from(this.hue,this.maxChromaValue,e).chroma;return this.chromaCache.set(e,r),r}};/**
 * @license
 * Copyright 2023 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */var it=class t{static isDisliked(e){let r=Math.round(e.hue)>=90&&Math.round(e.hue)<=111,n=Math.round(e.chroma)>16,o=Math.round(e.tone)<65;return r&&n&&o}static fixIfDisliked(e){return t.isDisliked(e)?I.from(e.hue,e.chroma,70):e}};/**
 * @license
 * Copyright 2023 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */var f=class{constructor(e,r,n,o){this.low=e,this.normal=r,this.medium=n,this.high=o}get(e){return e<=-1?this.low:e<0?J(this.low,this.normal,(e- -1)/1):e<.5?J(this.normal,this.medium,(e-0)/.5):e<1?J(this.medium,this.high,(e-.5)/.5):this.high}};/**
 * @license
 * Copyright 2022 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */var O=class t{static ratioOfTones(e,r){return e=Z(0,100,e),r=Z(0,100,r),t.ratioOfYs(V(e),V(r))}static ratioOfYs(e,r){let n=e>r?e:r,o=n===r?e:r;return(n+5)/(o+5)}static lighter(e,r){if(e<0||e>100)return-1;let n=V(e),o=r*(n+5)-5,i=t.ratioOfYs(o,n),s=Math.abs(i-r);if(i<r&&s>.04)return-1;let c=rt(o)+.4;return c<0||c>100?-1:c}static darker(e,r){if(e<0||e>100)return-1;let n=V(e),o=(n+5)/r-5,i=t.ratioOfYs(n,o),s=Math.abs(i-r);if(i<r&&s>.04)return-1;let c=rt(o)-.4;return c<0||c>100?-1:c}static lighterUnsafe(e,r){let n=t.lighter(e,r);return n<0?100:n}static darkerUnsafe(e,r){let n=t.darker(e,r);return n<0?0:n}};/**
 * @license
 * Copyright 2022 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */var l=class t{static fromPalette(e){return new t(e.name??"",e.palette,e.tone,e.isBackground??!1,e.background,e.secondBackground,e.contrastCurve,e.toneDeltaPair)}constructor(e,r,n,o,i,s,c,u){if(this.name=e,this.palette=r,this.tone=n,this.isBackground=o,this.background=i,this.secondBackground=s,this.contrastCurve=c,this.toneDeltaPair=u,this.hctCache=new Map,!i&&s)throw new Error(`Color ${e} has secondBackgrounddefined, but background is not defined.`);if(!i&&c)throw new Error(`Color ${e} has contrastCurvedefined, but background is not defined.`);if(i&&!c)throw new Error(`Color ${e} has backgrounddefined, but contrastCurve is not defined.`)}getArgb(e){return this.getHct(e).toInt()}getHct(e){let r=this.hctCache.get(e);if(r!=null)return r;let n=this.getTone(e),o=this.palette(e).getHct(n);return this.hctCache.size>4&&this.hctCache.clear(),this.hctCache.set(e,o),o}getTone(e){let r=e.contrastLevel<0;if(this.toneDeltaPair){let n=this.toneDeltaPair(e),o=n.roleA,i=n.roleB,s=n.delta,c=n.polarity,u=n.stayTogether,h=this.background(e).getTone(e),g=c==="nearer"||c==="lighter"&&!e.isDark||c==="darker"&&e.isDark,d=g?o:i,k=g?i:o,y=this.name===d.name,p=e.isDark?1:-1,M=d.contrastCurve.get(e.contrastLevel),F=k.contrastCurve.get(e.contrastLevel),C=d.tone(e),P=O.ratioOfTones(h,C)>=M?C:t.foregroundTone(h,M),R=k.tone(e),b=O.ratioOfTones(h,R)>=F?R:t.foregroundTone(h,F);return r&&(P=t.foregroundTone(h,M),b=t.foregroundTone(h,F)),(b-P)*p>=s||(b=Z(0,100,P+s*p),(b-P)*p>=s||(P=Z(0,100,b-s*p))),50<=P&&P<60?p>0?(P=60,b=Math.max(b,P+s*p)):(P=49,b=Math.min(b,P+s*p)):50<=b&&b<60&&(u?p>0?(P=60,b=Math.max(b,P+s*p)):(P=49,b=Math.min(b,P+s*p)):p>0?b=60:b=49),y?P:b}else{let n=this.tone(e);if(this.background==null)return n;let o=this.background(e).getTone(e),i=this.contrastCurve.get(e.contrastLevel);if(O.ratioOfTones(o,n)>=i||(n=t.foregroundTone(o,i)),r&&(n=t.foregroundTone(o,i)),this.isBackground&&50<=n&&n<60&&(O.ratioOfTones(49,o)>=i?n=49:n=60),this.secondBackground){let[s,c]=[this.background,this.secondBackground],[u,m]=[s(e).getTone(e),c(e).getTone(e)],[h,g]=[Math.max(u,m),Math.min(u,m)];if(O.ratioOfTones(h,n)>=i&&O.ratioOfTones(g,n)>=i)return n;let d=O.lighter(h,i),k=O.darker(g,i),y=[];return d!==-1&&y.push(d),k!==-1&&y.push(k),t.tonePrefersLightForeground(u)||t.tonePrefersLightForeground(m)?d<0?100:d:y.length===1?y[0]:k<0?0:k}return n}}static foregroundTone(e,r){let n=O.lighterUnsafe(e,r),o=O.darkerUnsafe(e,r),i=O.ratioOfTones(n,e),s=O.ratioOfTones(o,e);if(t.tonePrefersLightForeground(e)){let u=Math.abs(i-s)<.1&&i<r&&s<r;return i>=r||i>=s||u?n:o}else return s>=r||s>=i?o:n}static tonePrefersLightForeground(e){return Math.round(e)<60}static toneAllowsLightForeground(e){return Math.round(e)<=49}static enableLightForeground(e){return t.tonePrefersLightForeground(e)&&!t.toneAllowsLightForeground(e)?49:e}};/**
 * @license
 * Copyright 2023 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */var L=class{constructor(e,r,n,o,i){this.roleA=e,this.roleB=r,this.delta=n,this.polarity=o,this.stayTogether=i}};/**
 * @license
 * Copyright 2022 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */var K;(function(t){t[t.MONOCHROME=0]="MONOCHROME",t[t.NEUTRAL=1]="NEUTRAL",t[t.TONAL_SPOT=2]="TONAL_SPOT",t[t.VIBRANT=3]="VIBRANT",t[t.EXPRESSIVE=4]="EXPRESSIVE",t[t.FIDELITY=5]="FIDELITY",t[t.CONTENT=6]="CONTENT",t[t.RAINBOW=7]="RAINBOW",t[t.FRUIT_SALAD=8]="FRUIT_SALAD"})(K||(K={}));/**
 * @license
 * Copyright 2022 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */function tt(t){return t.variant===K.FIDELITY||t.variant===K.CONTENT}function A(t){return t.variant===K.MONOCHROME}function Kt(t,e,r,n){let o=r,i=I.from(t,e,r);if(i.chroma<e){let s=i.chroma;for(;i.chroma<e;){o+=n?-1:1;let c=I.from(t,e,o);if(s>c.chroma||Math.abs(c.chroma-e)<.4)break;let u=Math.abs(c.chroma-e),m=Math.abs(i.chroma-e);u<m&&(i=c),s=Math.max(s,c.chroma)}}return o}var a=class t{static highestSurface(e){return e.isDark?t.surfaceBright:t.surfaceDim}};a.contentAccentToneDelta=15;a.primaryPaletteKeyColor=l.fromPalette({name:"primary_palette_key_color",palette:t=>t.primaryPalette,tone:t=>t.primaryPalette.keyColor.tone});a.secondaryPaletteKeyColor=l.fromPalette({name:"secondary_palette_key_color",palette:t=>t.secondaryPalette,tone:t=>t.secondaryPalette.keyColor.tone});a.tertiaryPaletteKeyColor=l.fromPalette({name:"tertiary_palette_key_color",palette:t=>t.tertiaryPalette,tone:t=>t.tertiaryPalette.keyColor.tone});a.neutralPaletteKeyColor=l.fromPalette({name:"neutral_palette_key_color",palette:t=>t.neutralPalette,tone:t=>t.neutralPalette.keyColor.tone});a.neutralVariantPaletteKeyColor=l.fromPalette({name:"neutral_variant_palette_key_color",palette:t=>t.neutralVariantPalette,tone:t=>t.neutralVariantPalette.keyColor.tone});a.background=l.fromPalette({name:"background",palette:t=>t.neutralPalette,tone:t=>t.isDark?6:98,isBackground:!0});a.onBackground=l.fromPalette({name:"on_background",palette:t=>t.neutralPalette,tone:t=>t.isDark?90:10,background:t=>a.background,contrastCurve:new f(3,3,4.5,7)});a.surface=l.fromPalette({name:"surface",palette:t=>t.neutralPalette,tone:t=>t.isDark?6:98,isBackground:!0});a.surfaceDim=l.fromPalette({name:"surface_dim",palette:t=>t.neutralPalette,tone:t=>t.isDark?6:new f(87,87,80,75).get(t.contrastLevel),isBackground:!0});a.surfaceBright=l.fromPalette({name:"surface_bright",palette:t=>t.neutralPalette,tone:t=>t.isDark?new f(24,24,29,34).get(t.contrastLevel):98,isBackground:!0});a.surfaceContainerLowest=l.fromPalette({name:"surface_container_lowest",palette:t=>t.neutralPalette,tone:t=>t.isDark?new f(4,4,2,0).get(t.contrastLevel):100,isBackground:!0});a.surfaceContainerLow=l.fromPalette({name:"surface_container_low",palette:t=>t.neutralPalette,tone:t=>t.isDark?new f(10,10,11,12).get(t.contrastLevel):new f(96,96,96,95).get(t.contrastLevel),isBackground:!0});a.surfaceContainer=l.fromPalette({name:"surface_container",palette:t=>t.neutralPalette,tone:t=>t.isDark?new f(12,12,16,20).get(t.contrastLevel):new f(94,94,92,90).get(t.contrastLevel),isBackground:!0});a.surfaceContainerHigh=l.fromPalette({name:"surface_container_high",palette:t=>t.neutralPalette,tone:t=>t.isDark?new f(17,17,21,25).get(t.contrastLevel):new f(92,92,88,85).get(t.contrastLevel),isBackground:!0});a.surfaceContainerHighest=l.fromPalette({name:"surface_container_highest",palette:t=>t.neutralPalette,tone:t=>t.isDark?new f(22,22,26,30).get(t.contrastLevel):new f(90,90,84,80).get(t.contrastLevel),isBackground:!0});a.onSurface=l.fromPalette({name:"on_surface",palette:t=>t.neutralPalette,tone:t=>t.isDark?90:10,background:t=>a.highestSurface(t),contrastCurve:new f(4.5,7,11,21)});a.surfaceVariant=l.fromPalette({name:"surface_variant",palette:t=>t.neutralVariantPalette,tone:t=>t.isDark?30:90,isBackground:!0});a.onSurfaceVariant=l.fromPalette({name:"on_surface_variant",palette:t=>t.neutralVariantPalette,tone:t=>t.isDark?80:30,background:t=>a.highestSurface(t),contrastCurve:new f(3,4.5,7,11)});a.inverseSurface=l.fromPalette({name:"inverse_surface",palette:t=>t.neutralPalette,tone:t=>t.isDark?90:20});a.inverseOnSurface=l.fromPalette({name:"inverse_on_surface",palette:t=>t.neutralPalette,tone:t=>t.isDark?20:95,background:t=>a.inverseSurface,contrastCurve:new f(4.5,7,11,21)});a.outline=l.fromPalette({name:"outline",palette:t=>t.neutralVariantPalette,tone:t=>t.isDark?60:50,background:t=>a.highestSurface(t),contrastCurve:new f(1.5,3,4.5,7)});a.outlineVariant=l.fromPalette({name:"outline_variant",palette:t=>t.neutralVariantPalette,tone:t=>t.isDark?30:80,background:t=>a.highestSurface(t),contrastCurve:new f(1,1,3,4.5)});a.shadow=l.fromPalette({name:"shadow",palette:t=>t.neutralPalette,tone:t=>0});a.scrim=l.fromPalette({name:"scrim",palette:t=>t.neutralPalette,tone:t=>0});a.surfaceTint=l.fromPalette({name:"surface_tint",palette:t=>t.primaryPalette,tone:t=>t.isDark?80:40,isBackground:!0});a.primary=l.fromPalette({name:"primary",palette:t=>t.primaryPalette,tone:t=>A(t)?t.isDark?100:0:t.isDark?80:40,isBackground:!0,background:t=>a.highestSurface(t),contrastCurve:new f(3,4.5,7,7),toneDeltaPair:t=>new L(a.primaryContainer,a.primary,10,"nearer",!1)});a.onPrimary=l.fromPalette({name:"on_primary",palette:t=>t.primaryPalette,tone:t=>A(t)?t.isDark?10:90:t.isDark?20:100,background:t=>a.primary,contrastCurve:new f(4.5,7,11,21)});a.primaryContainer=l.fromPalette({name:"primary_container",palette:t=>t.primaryPalette,tone:t=>tt(t)?t.sourceColorHct.tone:A(t)?t.isDark?85:25:t.isDark?30:90,isBackground:!0,background:t=>a.highestSurface(t),contrastCurve:new f(1,1,3,4.5),toneDeltaPair:t=>new L(a.primaryContainer,a.primary,10,"nearer",!1)});a.onPrimaryContainer=l.fromPalette({name:"on_primary_container",palette:t=>t.primaryPalette,tone:t=>tt(t)?l.foregroundTone(a.primaryContainer.tone(t),4.5):A(t)?t.isDark?0:100:t.isDark?90:30,background:t=>a.primaryContainer,contrastCurve:new f(3,4.5,7,11)});a.inversePrimary=l.fromPalette({name:"inverse_primary",palette:t=>t.primaryPalette,tone:t=>t.isDark?40:80,background:t=>a.inverseSurface,contrastCurve:new f(3,4.5,7,7)});a.secondary=l.fromPalette({name:"secondary",palette:t=>t.secondaryPalette,tone:t=>t.isDark?80:40,isBackground:!0,background:t=>a.highestSurface(t),contrastCurve:new f(3,4.5,7,7),toneDeltaPair:t=>new L(a.secondaryContainer,a.secondary,10,"nearer",!1)});a.onSecondary=l.fromPalette({name:"on_secondary",palette:t=>t.secondaryPalette,tone:t=>A(t)?t.isDark?10:100:t.isDark?20:100,background:t=>a.secondary,contrastCurve:new f(4.5,7,11,21)});a.secondaryContainer=l.fromPalette({name:"secondary_container",palette:t=>t.secondaryPalette,tone:t=>{let e=t.isDark?30:90;return A(t)?t.isDark?30:85:tt(t)?Kt(t.secondaryPalette.hue,t.secondaryPalette.chroma,e,!t.isDark):e},isBackground:!0,background:t=>a.highestSurface(t),contrastCurve:new f(1,1,3,4.5),toneDeltaPair:t=>new L(a.secondaryContainer,a.secondary,10,"nearer",!1)});a.onSecondaryContainer=l.fromPalette({name:"on_secondary_container",palette:t=>t.secondaryPalette,tone:t=>A(t)?t.isDark?90:10:tt(t)?l.foregroundTone(a.secondaryContainer.tone(t),4.5):t.isDark?90:30,background:t=>a.secondaryContainer,contrastCurve:new f(3,4.5,7,11)});a.tertiary=l.fromPalette({name:"tertiary",palette:t=>t.tertiaryPalette,tone:t=>A(t)?t.isDark?90:25:t.isDark?80:40,isBackground:!0,background:t=>a.highestSurface(t),contrastCurve:new f(3,4.5,7,7),toneDeltaPair:t=>new L(a.tertiaryContainer,a.tertiary,10,"nearer",!1)});a.onTertiary=l.fromPalette({name:"on_tertiary",palette:t=>t.tertiaryPalette,tone:t=>A(t)?t.isDark?10:90:t.isDark?20:100,background:t=>a.tertiary,contrastCurve:new f(4.5,7,11,21)});a.tertiaryContainer=l.fromPalette({name:"tertiary_container",palette:t=>t.tertiaryPalette,tone:t=>{if(A(t))return t.isDark?60:49;if(!tt(t))return t.isDark?30:90;let e=t.tertiaryPalette.getHct(t.sourceColorHct.tone);return it.fixIfDisliked(e).tone},isBackground:!0,background:t=>a.highestSurface(t),contrastCurve:new f(1,1,3,4.5),toneDeltaPair:t=>new L(a.tertiaryContainer,a.tertiary,10,"nearer",!1)});a.onTertiaryContainer=l.fromPalette({name:"on_tertiary_container",palette:t=>t.tertiaryPalette,tone:t=>A(t)?t.isDark?0:100:tt(t)?l.foregroundTone(a.tertiaryContainer.tone(t),4.5):t.isDark?90:30,background:t=>a.tertiaryContainer,contrastCurve:new f(3,4.5,7,11)});a.error=l.fromPalette({name:"error",palette:t=>t.errorPalette,tone:t=>t.isDark?80:40,isBackground:!0,background:t=>a.highestSurface(t),contrastCurve:new f(3,4.5,7,7),toneDeltaPair:t=>new L(a.errorContainer,a.error,10,"nearer",!1)});a.onError=l.fromPalette({name:"on_error",palette:t=>t.errorPalette,tone:t=>t.isDark?20:100,background:t=>a.error,contrastCurve:new f(4.5,7,11,21)});a.errorContainer=l.fromPalette({name:"error_container",palette:t=>t.errorPalette,tone:t=>t.isDark?30:90,isBackground:!0,background:t=>a.highestSurface(t),contrastCurve:new f(1,1,3,4.5),toneDeltaPair:t=>new L(a.errorContainer,a.error,10,"nearer",!1)});a.onErrorContainer=l.fromPalette({name:"on_error_container",palette:t=>t.errorPalette,tone:t=>A(t)?t.isDark?90:10:t.isDark?90:30,background:t=>a.errorContainer,contrastCurve:new f(3,4.5,7,11)});a.primaryFixed=l.fromPalette({name:"primary_fixed",palette:t=>t.primaryPalette,tone:t=>A(t)?40:90,isBackground:!0,background:t=>a.highestSurface(t),contrastCurve:new f(1,1,3,4.5),toneDeltaPair:t=>new L(a.primaryFixed,a.primaryFixedDim,10,"lighter",!0)});a.primaryFixedDim=l.fromPalette({name:"primary_fixed_dim",palette:t=>t.primaryPalette,tone:t=>A(t)?30:80,isBackground:!0,background:t=>a.highestSurface(t),contrastCurve:new f(1,1,3,4.5),toneDeltaPair:t=>new L(a.primaryFixed,a.primaryFixedDim,10,"lighter",!0)});a.onPrimaryFixed=l.fromPalette({name:"on_primary_fixed",palette:t=>t.primaryPalette,tone:t=>A(t)?100:10,background:t=>a.primaryFixedDim,secondBackground:t=>a.primaryFixed,contrastCurve:new f(4.5,7,11,21)});a.onPrimaryFixedVariant=l.fromPalette({name:"on_primary_fixed_variant",palette:t=>t.primaryPalette,tone:t=>A(t)?90:30,background:t=>a.primaryFixedDim,secondBackground:t=>a.primaryFixed,contrastCurve:new f(3,4.5,7,11)});a.secondaryFixed=l.fromPalette({name:"secondary_fixed",palette:t=>t.secondaryPalette,tone:t=>A(t)?80:90,isBackground:!0,background:t=>a.highestSurface(t),contrastCurve:new f(1,1,3,4.5),toneDeltaPair:t=>new L(a.secondaryFixed,a.secondaryFixedDim,10,"lighter",!0)});a.secondaryFixedDim=l.fromPalette({name:"secondary_fixed_dim",palette:t=>t.secondaryPalette,tone:t=>A(t)?70:80,isBackground:!0,background:t=>a.highestSurface(t),contrastCurve:new f(1,1,3,4.5),toneDeltaPair:t=>new L(a.secondaryFixed,a.secondaryFixedDim,10,"lighter",!0)});a.onSecondaryFixed=l.fromPalette({name:"on_secondary_fixed",palette:t=>t.secondaryPalette,tone:t=>10,background:t=>a.secondaryFixedDim,secondBackground:t=>a.secondaryFixed,contrastCurve:new f(4.5,7,11,21)});a.onSecondaryFixedVariant=l.fromPalette({name:"on_secondary_fixed_variant",palette:t=>t.secondaryPalette,tone:t=>A(t)?25:30,background:t=>a.secondaryFixedDim,secondBackground:t=>a.secondaryFixed,contrastCurve:new f(3,4.5,7,11)});a.tertiaryFixed=l.fromPalette({name:"tertiary_fixed",palette:t=>t.tertiaryPalette,tone:t=>A(t)?40:90,isBackground:!0,background:t=>a.highestSurface(t),contrastCurve:new f(1,1,3,4.5),toneDeltaPair:t=>new L(a.tertiaryFixed,a.tertiaryFixedDim,10,"lighter",!0)});a.tertiaryFixedDim=l.fromPalette({name:"tertiary_fixed_dim",palette:t=>t.tertiaryPalette,tone:t=>A(t)?30:80,isBackground:!0,background:t=>a.highestSurface(t),contrastCurve:new f(1,1,3,4.5),toneDeltaPair:t=>new L(a.tertiaryFixed,a.tertiaryFixedDim,10,"lighter",!0)});a.onTertiaryFixed=l.fromPalette({name:"on_tertiary_fixed",palette:t=>t.tertiaryPalette,tone:t=>A(t)?100:10,background:t=>a.tertiaryFixedDim,secondBackground:t=>a.tertiaryFixed,contrastCurve:new f(4.5,7,11,21)});a.onTertiaryFixedVariant=l.fromPalette({name:"on_tertiary_fixed_variant",palette:t=>t.tertiaryPalette,tone:t=>A(t)?90:30,background:t=>a.tertiaryFixedDim,secondBackground:t=>a.tertiaryFixed,contrastCurve:new f(3,4.5,7,11)});/**
 * @license
 * Copyright 2022 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */var ct=class{constructor(e){this.sourceColorArgb=e.sourceColorArgb,this.variant=e.variant,this.contrastLevel=e.contrastLevel,this.isDark=e.isDark,this.sourceColorHct=I.fromInt(e.sourceColorArgb),this.primaryPalette=e.primaryPalette,this.secondaryPalette=e.secondaryPalette,this.tertiaryPalette=e.tertiaryPalette,this.neutralPalette=e.neutralPalette,this.neutralVariantPalette=e.neutralVariantPalette,this.errorPalette=_.fromHueAndChroma(25,84)}static getRotatedHue(e,r,n){let o=e.hue;if(r.length!==n.length)throw new Error(`mismatch between hue length ${r.length} & rotations ${n.length}`);if(n.length===1)return X(e.hue+n[0]);let i=r.length;for(let s=0;s<=i-2;s++){let c=r[s],u=r[s+1];if(c<o&&o<u)return X(o+n[s])}return o}getArgb(e){return e.getArgb(this)}getHct(e){return e.getHct(this)}get primaryPaletteKeyColor(){return this.getArgb(a.primaryPaletteKeyColor)}get secondaryPaletteKeyColor(){return this.getArgb(a.secondaryPaletteKeyColor)}get tertiaryPaletteKeyColor(){return this.getArgb(a.tertiaryPaletteKeyColor)}get neutralPaletteKeyColor(){return this.getArgb(a.neutralPaletteKeyColor)}get neutralVariantPaletteKeyColor(){return this.getArgb(a.neutralVariantPaletteKeyColor)}get background(){return this.getArgb(a.background)}get onBackground(){return this.getArgb(a.onBackground)}get surface(){return this.getArgb(a.surface)}get surfaceDim(){return this.getArgb(a.surfaceDim)}get surfaceBright(){return this.getArgb(a.surfaceBright)}get surfaceContainerLowest(){return this.getArgb(a.surfaceContainerLowest)}get surfaceContainerLow(){return this.getArgb(a.surfaceContainerLow)}get surfaceContainer(){return this.getArgb(a.surfaceContainer)}get surfaceContainerHigh(){return this.getArgb(a.surfaceContainerHigh)}get surfaceContainerHighest(){return this.getArgb(a.surfaceContainerHighest)}get onSurface(){return this.getArgb(a.onSurface)}get surfaceVariant(){return this.getArgb(a.surfaceVariant)}get onSurfaceVariant(){return this.getArgb(a.onSurfaceVariant)}get inverseSurface(){return this.getArgb(a.inverseSurface)}get inverseOnSurface(){return this.getArgb(a.inverseOnSurface)}get outline(){return this.getArgb(a.outline)}get outlineVariant(){return this.getArgb(a.outlineVariant)}get shadow(){return this.getArgb(a.shadow)}get scrim(){return this.getArgb(a.scrim)}get surfaceTint(){return this.getArgb(a.surfaceTint)}get primary(){return this.getArgb(a.primary)}get onPrimary(){return this.getArgb(a.onPrimary)}get primaryContainer(){return this.getArgb(a.primaryContainer)}get onPrimaryContainer(){return this.getArgb(a.onPrimaryContainer)}get inversePrimary(){return this.getArgb(a.inversePrimary)}get secondary(){return this.getArgb(a.secondary)}get onSecondary(){return this.getArgb(a.onSecondary)}get secondaryContainer(){return this.getArgb(a.secondaryContainer)}get onSecondaryContainer(){return this.getArgb(a.onSecondaryContainer)}get tertiary(){return this.getArgb(a.tertiary)}get onTertiary(){return this.getArgb(a.onTertiary)}get tertiaryContainer(){return this.getArgb(a.tertiaryContainer)}get onTertiaryContainer(){return this.getArgb(a.onTertiaryContainer)}get error(){return this.getArgb(a.error)}get onError(){return this.getArgb(a.onError)}get errorContainer(){return this.getArgb(a.errorContainer)}get onErrorContainer(){return this.getArgb(a.onErrorContainer)}get primaryFixed(){return this.getArgb(a.primaryFixed)}get primaryFixedDim(){return this.getArgb(a.primaryFixedDim)}get onPrimaryFixed(){return this.getArgb(a.onPrimaryFixed)}get onPrimaryFixedVariant(){return this.getArgb(a.onPrimaryFixedVariant)}get secondaryFixed(){return this.getArgb(a.secondaryFixed)}get secondaryFixedDim(){return this.getArgb(a.secondaryFixedDim)}get onSecondaryFixed(){return this.getArgb(a.onSecondaryFixed)}get onSecondaryFixedVariant(){return this.getArgb(a.onSecondaryFixedVariant)}get tertiaryFixed(){return this.getArgb(a.tertiaryFixed)}get tertiaryFixedDim(){return this.getArgb(a.tertiaryFixedDim)}get onTertiaryFixed(){return this.getArgb(a.onTertiaryFixed)}get onTertiaryFixedVariant(){return this.getArgb(a.onTertiaryFixedVariant)}};/**
 * @license
 * Copyright 2022 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */var ut=class extends ct{constructor(e,r,n){super({sourceColorArgb:e.toInt(),variant:K.TONAL_SPOT,contrastLevel:n,isDark:r,primaryPalette:_.fromHueAndChroma(e.hue,36),secondaryPalette:_.fromHueAndChroma(e.hue,16),tertiaryPalette:_.fromHueAndChroma(X(e.hue+60),24),neutralPalette:_.fromHueAndChroma(e.hue,6),neutralVariantPalette:_.fromHueAndChroma(e.hue,8)})}};/**
 * @license
 * Copyright 2021 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */function St(t){let e=bt(t),r=yt(t),n=Pt(t),o=[e.toString(16),r.toString(16),n.toString(16)];for(let[i,s]of o.entries())s.length===1&&(o[i]="0"+s);return"#"+o.join("")}function Lt(t){t=t.replace("#","");let e=t.length===3,r=t.length===6,n=t.length===8;if(!e&&!r&&!n)throw new Error("unexpected hex "+t);let o=0,i=0,s=0;return e?(o=Y(t.slice(0,1).repeat(2)),i=Y(t.slice(1,2).repeat(2)),s=Y(t.slice(2,3).repeat(2))):r?(o=Y(t.slice(0,2)),i=Y(t.slice(2,4)),s=Y(t.slice(4,6))):n&&(o=Y(t.slice(2,4)),i=Y(t.slice(4,6)),s=Y(t.slice(6,8))),(255<<24|(o&255)<<16|(i&255)<<8|s&255)>>>0}function Y(t){return parseInt(t,16)}return Ut(Jt);})();
