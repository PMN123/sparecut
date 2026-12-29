/* All examples are fictional cutting jobs, measured in whole grid units. */
(function(root){
  const rectangle = (width,x,y,w,h) => Array.from({length:w*h},(_,i)=>x+i%w+(y+Math.floor(i/w))*width);
  const examples = [
    {version:1, title:'Holiday gift drive', unit:'cm',
      scraps:[{w:18,h:12,blocked:rectangle(18,12,0,6,4)}],
      fresh:{w:21,h:29},parts:[
        {name:'Note card',w:8,h:6,count:2,turn:'locked'},
        {name:'Gift tag',w:6,h:4,count:3,turn:'locked'},
        {name:'Seal label',w:4,h:3,count:2,turn:'locked'}
      ]},
    {version:1, title:'Library bookmarks', unit:'in',
      scraps:[{w:8,h:6,blocked:[0,1,8,9,16,17]},{w:5,h:7,blocked:[18,19,23,24]}],
      fresh:{w:8,h:11}, parts:[
        {name:'Bookmark',w:2,h:6,count:4,turn:'free'},
        {name:'Spine label',w:1,h:3,count:4,turn:'free'},
        {name:'Pocket',w:2,h:2,count:2,turn:'locked'}
      ]},
    {version:1,title:'Split scrap',unit:'in',scraps:[{w:6,h:4,blocked:[2,8,14,20]}],
      fresh:{w:6,h:4},parts:[
        {name:'Banner',w:4,h:2,count:1,turn:'locked'},
        {name:'Card',w:3,h:4,count:1,turn:'locked'}
      ]},
    {version:1,title:'New project',unit:'cm',scraps:[{w:15,h:10,blocked:[]}],
      fresh:{w:21,h:29},parts:[{name:'Card',w:6,h:4,count:1,turn:'locked'}]}
  ];
  if (typeof module !== 'undefined' && module.exports) module.exports=examples;
  else root.samples=examples;
})(globalThis);
